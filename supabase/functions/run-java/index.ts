import { createClient } from "npm:@supabase/supabase-js@2.89.0";

const allowedOrigin = "https://prathameshpowar1910.github.io";
const corsHeaders = {
  "Access-Control-Allow-Origin": allowedOrigin,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const CATALOGUE_URL = "https://raw.githubusercontent.com/prathameshpowar1910/sde2-interview-prep/main/practice/index.json";
const JUDGE0_URL = "https://judge0-ce.p.rapidapi.com/submissions";
const MAX_SOURCE_LENGTH = 30000;
let catalogueCache: { at: number; data: any } | null = null;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

function normalize(value: string) {
  return value.replace(/\r/g, "").trim().split(/\s+/).join(" ");
}

async function getCatalogue() {
  if (catalogueCache && Date.now() - catalogueCache.at < 30_000) return catalogueCache.data;
  const response = await fetch(CATALOGUE_URL, { headers: { "Accept": "application/json" } });
  if (!response.ok) throw new Error("Exercise catalogue is temporarily unavailable.");
  const data = await response.json();
  if (!Array.isArray(data?.exercises)) throw new Error("Exercise catalogue is invalid.");
  catalogueCache = { at: Date.now(), data };
  return data;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (origin && origin !== allowedOrigin) return json({ error: "Origin not allowed." }, 403);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return json({ error: "Sign in to run code." }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !publishableKey) return json({ error: "Authentication service is not configured." }, 503);

  const userClient = createClient(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user) return json({ error: "Your session is invalid or expired. Sign in again." }, 401);

  let input: Record<string, unknown>;
  try { input = await req.json(); } catch { return json({ error: "Request body must be valid JSON." }, 400); }

  const exerciseId = input.exercise_id;
  const testCaseIndex = input.test_case_index;
  const sourceCode = input.source_code;
  if (typeof exerciseId !== "string" || !/^[a-z0-9-]{3,100}$/.test(exerciseId))
    return json({ error: "A valid exercise ID is required." }, 400);
  const testIndex = typeof testCaseIndex === "number" ? testCaseIndex : -1;
  if (!Number.isInteger(testIndex) || testIndex < 0 || testIndex > 20)
    return json({ error: "A valid test case index is required." }, 400);
  if (typeof sourceCode !== "string" || sourceCode.trim().length === 0 || sourceCode.length > MAX_SOURCE_LENGTH)
    return json({ error: "Java source code must contain 1–30,000 characters." }, 400);

  let testCase: { stdin: string; expected_output: string };
  try {
    const catalogue = await getCatalogue();
    const exercise = catalogue.exercises.find((item: any) => item.id === exerciseId);
    if (!exercise || exercise.coding?.language !== "java" || !Array.isArray(exercise.coding?.test_cases))
      return json({ error: "This exercise does not have an executable Java test suite." }, 404);
    testCase = exercise.coding.test_cases[testIndex];
    if (!testCase || typeof testCase.stdin !== "string" || typeof testCase.expected_output !== "string")
      return json({ error: "Unknown test case." }, 400);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Could not load trusted tests." }, 503);
  }

  const runnerKey = Deno.env.get("CODE_RUNNER_API_KEY");
  if (!runnerKey) return json({ error: "Managed runner credentials are not configured yet." }, 503);

  const { data: allowed, error: quotaError } = await userClient.rpc("consume_code_execution_quota");
  if (quotaError) return json({ error: "Could not verify execution quota. Try again shortly." }, 503);
  if (allowed !== true) return json({ error: "Hourly execution limit reached (30 test runs per hour). Try again later." }, 429);

  const endpoint = new URL(JUDGE0_URL);
  endpoint.searchParams.set("base64_encoded", "false");
  endpoint.searchParams.set("wait", "true");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "X-RapidAPI-Key": runnerKey,
        "X-RapidAPI-Host": "judge0-ce.p.rapidapi.com",
      },
      body: JSON.stringify({
        source_code: sourceCode,
        language_id: 62,
        stdin: testCase.stdin,
        cpu_time_limit: 3,
        cpu_extra_time: 1,
        wall_time_limit: 5,
        memory_limit: 128000,
        max_processes_and_or_threads: 30,
        enable_per_process_and_thread_time_limit: true,
        enable_per_process_and_thread_memory_limit: true,
      }),
      signal: controller.signal,
    });
    const raw = await response.text();
    if (!response.ok) return json({ error: "Managed runner returned HTTP " + response.status + ".", detail: raw.slice(0, 500) }, 502);
    let result: Record<string, any>;
    try { result = JSON.parse(raw); } catch { return json({ error: "Managed runner returned an invalid response." }, 502); }
    const stdout = typeof result.stdout === "string" ? result.stdout.slice(0, 20000) : "";
    const stderr = typeof result.stderr === "string" ? result.stderr.slice(0, 20000) : "";
    const compileOutput = typeof result.compile_output === "string" ? result.compile_output.slice(0, 20000) : "";
    const status = result.status ?? null;
    const statusId = Number(status?.id ?? 0);
    const passed = statusId === 3 && normalize(stdout) === normalize(testCase.expected_output);
    return json({
      status,
      stdout,
      stderr,
      compile_output: compileOutput,
      time: result.time ?? null,
      memory: result.memory ?? null,
      passed,
      expected_output: testCase.expected_output,
    });
  } catch (error) {
    const message = error instanceof Error && error.name === "AbortError"
      ? "Execution timed out while waiting for the managed runner."
      : "Could not reach the managed Java runner.";
    return json({ error: message }, 504);
  } finally {
    clearTimeout(timeout);
  }
});