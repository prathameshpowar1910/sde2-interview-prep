importScripts("https://cjrtnc.leaningtech.com/5.0/loader.js");

let initialized = false;
let stage = "worker-loaded";

async function readText(path) {
  const blob = await cjFileBlob(path);
  return await blob.text();
}

function errorDetails(error) {
  if (error instanceof Error) {
    return {
      message: error.message || error.name || "Unknown Java runtime error",
      stack: error.stack || "",
      name: error.name || "Error"
    };
  }
  return { message: String(error), stack: "", name: "UnknownError" };
}

self.addEventListener("error", (event) => {
  self.postMessage({
    error: event.message || "Uncaught error inside the Java worker.",
    stack: event.error && event.error.stack ? event.error.stack : "",
    stage: stage
  });
});

self.addEventListener("unhandledrejection", (event) => {
  const details = errorDetails(event.reason);
  self.postMessage({
    error: details.message,
    stack: details.stack,
    stage: stage
  });
});

self.onmessage = async (event) => {
  const { source, tests } = event.data || {};
  if (typeof source !== "string" || !Array.isArray(tests) || tests.length < 1 || tests.length > 10) {
    self.postMessage({ error: "Invalid Java execution request.", stage: "request-validation" });
    return;
  }

  try {
    if (!initialized) {
      stage = "cheerpj-init";
      await cheerpjInit({
        version: 17,
        status: "none",
        overrideDocumentBase: "https://prathameshpowar1910.github.io/sde2-interview-prep/",
        enableDebug: true,
        execCallback: () => {}
      });
      initialized = true;
    }

    stage = "write-source-and-tests";
    cheerpOSAddStringFile("/str/source.java", source);
    tests.forEach((test, index) => {
      cheerpOSAddStringFile("/str/test-" + index + ".txt", String(test.stdin || ""));
    });

    stage = "run-forge-runner";
    const exitCode = await cheerpjRunMain(
      "forge.ForgeRunner",
      "/app/sde2-interview-prep/runtime/forge-runner.jar",
      String(tests.length)
    );

    stage = "read-runner-error";
    const runnerError = await readText("/files/forge-runner-error.txt").catch(() => "");
    if (runnerError) throw new Error(runnerError);
    if (exitCode !== 0) {
      throw new Error("The local Java runtime exited with code " + exitCode + ".");
    }

    stage = "read-test-results";
    const compileOutput = await readText("/files/forge-compile.txt").catch(() => "");
    const results = [];
    for (let i = 0; i < tests.length; i++) {
      const [status, stdout, stderr] = await Promise.all([
        readText("/files/forge-status-" + i + ".txt").catch(() => "RUNTIME_ERROR"),
        readText("/files/forge-stdout-" + i + ".txt").catch(() => ""),
        readText("/files/forge-stderr-" + i + ".txt").catch(() => "")
      ]);
      results.push({
        status,
        stdout,
        stderr,
        compile_output: status === "COMPILE_ERROR" ? compileOutput : ""
      });
    }

    stage = "complete";
    self.postMessage({ results });
  } catch (error) {
    const details = errorDetails(error);
    const javaStage = await readText("/files/forge-stage.txt").catch(() => "No Java stage marker was written.");
    self.postMessage({
      error: details.message,
      java_stage: javaStage,
      stack: details.stack,
      name: details.name,
      stage: stage
    });
  }
};
