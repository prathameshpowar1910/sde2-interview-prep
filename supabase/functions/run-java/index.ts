import { createClient } from "npm:@supabase/supabase-js@2.89.0";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});
Deno.serve(async (req: Request) => {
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
  const sourceCode = input.source_code, stdin = input.stdin ?? "", expectedOutput = input.expected_output ?? "";
  if (typeof sourceCode !== "string" || sourceCode.trim().length === 0 || sourceCode.length > 30000)
    return json({ error: "Java source code must contain 1–30,000 characters." }, 400);
  if (typeof stdin !== "string" || stdin.length > 10000 || typeof expectedOutput !== "string" || expectedOutput.length > 10000)
    return json({ error: "Input or expected output is too large." }, 400);
  const runnerUrl = Deno.env.get("CODE_RUNNER_URL");
  if (!runnerUrl) return json({ error: "The isolated Java runner is not connected yet. The editor and account sync are ready; runner configuration is the remaining deployment step." }, 503);
  let endpoint: URL;
  try {
    endpoint = new URL(runnerUrl);
    if (endpoint.protocol !== "https:") return json({ error: "The configured runner must use HTTPS." }, 503);
  } catch { return json({ error: "The configured runner URL is invalid." }, 503); }
  endpoint.pathname = endpoint.pathname.replace(/\/$/, "") + "/submissions";
  endpoint.searchParams.set("base64_encoded", "false");
  endpoint.searchParams.set("wait", "true");
  const headers: Record<string, string> = { "Content-Type": "application/json", "Accept": "application/json" };
  const runnerKey = Deno.env.get("CODE_RUNNER_API_KEY");
  if (runnerKey) headers["X-Auth-Token"] = runnerKey;
  const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(endpoint, {
      method: "POST", headers,
      body: JSON.stringify({
        source_code: sourceCode, language_id: 62, stdin, expected_output: expectedOutput,
        cpu_time_limit: 3, cpu_extra_time: 1, wall_time_limit: 5, memory_limit: 128000,
        max_processes_and_or_threads: 30,
        enable_per_process_and_thread_time_limit: true,
        enable_per_process_and_thread_memory_limit: true,
      }),
      signal: controller.signal,
    });
    const raw = await response.text();
    if (!response.ok) return json({ error: "The code runner returned HTTP " + response.status + ".", detail: raw.slice(0, 1200) }, 502);
    let result: Record<string, unknown>;
    try { result = JSON.parse(raw); } catch { return json({ error: "The code runner returned an invalid response." }, 502); }
    return json({
      status: result.status ?? null,
      stdout: typeof result.stdout === "string" ? result.stdout.slice(0, 20000) : "",
      stderr: typeof result.stderr === "string" ? result.stderr.slice(0, 20000) : "",
      compile_output: typeof result.compile_output === "string" ? result.compile_output.slice(0, 20000) : "",
      time: result.time ?? null, memory: result.memory ?? null,
    });
  } catch (error) {
    return json({ error: error instanceof Error && error.name === "AbortError"
      ? "Execution timed out while waiting for the runner."
      : "Could not reach the isolated Java runner." }, 504);
  } finally { clearTimeout(timeout); }
});