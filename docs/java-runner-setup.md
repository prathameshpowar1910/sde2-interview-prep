# FORGE Java execution (zero-cost browser mode)

FORGE executes Java locally in the learner's browser using CheerpJ 5.1 and WebAssembly. There is no paid execution API, server-side compiler, or code-execution service. Google sign-in is optional for execution and is used only to save private submission history and progress in Supabase.

## Licensing

CheerpJ Community is free for personal, educational and hobby use, and for non-commercial free/open-source projects loaded from the CheerpJ CDN, with a visible "Built with CheerpJ" credit. Business use requires a different licence. Review the current terms before using FORGE commercially:

- https://cheerpj.com/docs/licensing
- https://cheerpj.com/licensing/

FORGE includes the required attribution in the Java workspace. CheerpJ runtime files are loaded from its CDN; no runtime files are copied into this repository.

## Architecture

1. Monaco remains the code editor.
2. The page sends source code and public exercise test inputs to a dedicated Web Worker.
3. The worker loads CheerpJ 5.1, which provides a Java 17 OpenJDK runtime in WebAssembly.
4. A small Java harness invokes the JDK compiler (javax.tools.ToolProvider), compiles Main.java, runs it for each test case, and returns stdout/stderr and compiler diagnostics.
5. The browser compares output with the exercise catalogue's expected output.
6. If the learner is signed in, FORGE saves the submission and exercise progress to Supabase. Guest execution is available without saving cloud history.

## Limits and safety

- Java source is limited to 30,000 characters.
- The test catalogue is limited to 10 cases per run.
- The parent page terminates the worker after a 90-second execution timeout.
- Java executes in a browser worker, not on the FORGE server or Supabase.
- Browser-local execution is not a hardened multi-tenant server sandbox. It cannot guarantee strict CPU or memory quotas. Learners should run only code they understand, and the worker is terminated if execution stalls.
- Thread scheduling is browser-managed; concurrency exercises are useful for language/API practice but are not a substitute for benchmarking on a native JVM.
- First startup downloads the Java runtime and may take noticeably longer; subsequent loads benefit from browser caching.

## Deployment

The Pages workflow compiles runtime/src/ForgeRunner.java into runtime/forge-runner.jar before publishing the static site. The JAR is a build artifact, not a committed binary.

## Verification checklist

1. Run the two supported Java exercises.
2. Verify compile errors, wrong answers, runtime exceptions and passing output.
3. Verify a timed-out worker can be terminated and a new run can start.
4. Verify guest users can execute without authentication.
5. Verify signed-in submissions remain isolated by Supabase RLS.
