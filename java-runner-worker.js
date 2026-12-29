importScripts("https://cjrtnc.leaningtech.com/5.1/loader.js");
let initialized = false;
async function readText(path) {
  const blob = await cjFileBlob(path);
  return await blob.text();
}
self.onmessage = async (event) => {
  const { source, tests } = event.data || {};
  if (typeof source !== "string" || !Array.isArray(tests) || tests.length < 1 || tests.length > 10) {
    self.postMessage({ error: "Invalid Java execution request." });
    return;
  }
  try {
    if (!initialized) {
      await cheerpjInit({ version: 17, status: "none", overrideDocumentBase: "https://prathameshpowar1910.github.io/sde2-interview-prep/", execCallback: () => {} });
      initialized = true;
    }
    cheerpOSAddStringFile("/str/source.java", source);
    tests.forEach((test, index) => cheerpOSAddStringFile("/str/test-" + index + ".txt", String(test.stdin || "")));
    const exitCode = await cheerpjRunMain("forge.ForgeRunner", "/app/sde2-interview-prep/runtime/forge-runner.jar", String(tests.length));
    const runnerError = await readText("/files/forge-runner-error.txt").catch(() => "");
    if (runnerError) throw new Error(runnerError);
    if (exitCode !== 0) throw new Error("The local Java runtime exited with code " + exitCode + ".");
    const compileOutput = await readText("/files/forge-compile.txt").catch(() => "");
    const results = [];
    for (let i = 0; i < tests.length; i++) {
      const [status, stdout, stderr] = await Promise.all([
        readText("/files/forge-status-" + i + ".txt").catch(() => "RUNTIME_ERROR"),
        readText("/files/forge-stdout-" + i + ".txt").catch(() => ""),
        readText("/files/forge-stderr-" + i + ".txt").catch(() => "")
      ]);
      results.push({ status, stdout, stderr, compile_output: status === "COMPILE_ERROR" ? compileOutput : "" });
    }
    self.postMessage({ results });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
