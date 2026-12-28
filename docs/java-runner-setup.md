# FORGE Java runner setup

The FORGE browser editor and authenticated execution proxy are deployed. Code is **not** executed in the browser or Supabase database. The Supabase Edge Function `run-java` forwards each authenticated request to a separately hosted Judge0-compatible Java 17 runner.

## Required runner configuration

Configure these Edge Function secrets in the Supabase project:

- `CODE_RUNNER_URL`: HTTPS base URL of the Judge0 CE-compatible service, without the `/submissions` suffix.
- `CODE_RUNNER_API_KEY`: optional runner authentication token. The proxy sends it as `X-Auth-Token`.

The runner must support Judge0 CE's `POST /submissions?base64_encoded=false&wait=true` endpoint and language ID `62` (Java 17). It should enforce CPU, wall-clock, memory and process limits. Do not point this at an untrusted service or a public demo endpoint.

## Security properties in FORGE

- The Edge Function requires a valid Supabase user JWT.
- The runner URL and optional token are server-side secrets; the browser never receives them.
- The function accepts Java source only, caps source and input sizes, and does not accept a runner URL from the caller.
- The request applies CPU (3s), wall-clock (5s), memory (128 MB) and process-count limits.
- Submission history is stored in `user_code_submissions`; RLS permits each authenticated user to read and insert only their own rows.
- The UI requires Google sign-in to execute code. Guests can inspect the editor and starter code.

## Smoke test after configuring secrets

1. Open a supported Java exercise from FORGE Practice.
2. Sign in with Google.
3. Run the visible test suite.
4. Confirm all test cases show a verdict and the submission appears in Recent submissions.
5. Sign in with a second account and confirm the first account's history is not visible.

Until `CODE_RUNNER_URL` is configured, the function deliberately returns HTTP 503 with a setup message. This avoids silently sending learner code to an unspecified third party.
