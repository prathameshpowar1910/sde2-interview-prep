# FORGE Java runner setup

The FORGE browser editor uses the authenticated Supabase Edge Function `run-java`. Java is executed by a managed Judge0 CE service; code is never executed in the browser or database.

## Managed provider and cost model

The initial integration targets the official Judge0 CE API distributed through RapidAPI. Its currently listed Basic plan is pay-per-use at **US$0.0017 per submission**, with a 10 GB monthly bandwidth allowance and additional bandwidth charges beyond that allowance. Each visible test case is a separate Judge0 submission, so a three-case exercise run costs approximately US$0.0051 before any bandwidth overage. Pricing can change; verify the current plan in the provider dashboard before enabling it.

- Judge0 CE API: https://rapidapi.com/judge0-official/api/Judge0%20CE/pricing
- Judge0 API documentation: https://ce.judge0.com/docs

Do not use a public demo endpoint for production learner code.

## One-time provider setup

1. Have the account owner review the current pricing, terms and billing controls.
2. Subscribe to the lowest pay-per-use plan appropriate for testing.
3. Create an API key for the Judge0 CE API.
4. In the Supabase Dashboard, open **Edge Function Secrets** for project `mvqhlujifglpaazzlokw`.
5. Add the secret `CODE_RUNNER_API_KEY` with the API key value. Do not put the key in GitHub, `coding.html`, or a browser environment variable.
6. The function calls the fixed HTTPS host `judge0-ce.p.rapidapi.com`; the caller cannot supply a host or URL.

The Edge Function does not require a runner URL secret. It sends the RapidAPI headers `X-RapidAPI-Key` and `X-RapidAPI-Host` from the server.

## Security controls

- Supabase Edge Function JWT verification remains enabled; the function also validates the current user with `auth.getUser()`.
- CORS is restricted to the FORGE GitHub Pages origin.
- The browser sends only `exercise_id`, `test_case_index` and Java source code.
- The Edge Function fetches the shared public exercise catalogue from the fixed GitHub raw URL. Test stdin and expected output are never accepted from the browser.
- Only catalogue exercises with Java tests can execute; unknown exercise IDs and test indices are rejected.
- A database-backed atomic quota limits each authenticated user to 30 test submissions per hour.
- Source is capped at 30,000 characters; Judge0 receives Java 17 (language ID 62), 3 seconds CPU, 5 seconds wall time and 128 MB memory.
- Runner credentials remain in Supabase Edge Function Secrets and are never returned to the browser.
- Submission history is stored in `user_code_submissions`; RLS limits access to each user's own records.
- The runner API is called only from the Edge Function, not directly from the browser.

## Smoke test after adding the API key

1. Open a supported Java exercise from FORGE Practice.
2. Sign in with Google.
3. Run the visible test suite.
4. Confirm each test displays a verdict and the submission appears in Recent submissions.
5. Sign in with a second account and confirm the first account's history is not visible.
6. Confirm an unauthenticated request is rejected and a request with an unknown exercise ID or test index is rejected.
7. Confirm the hourly quota rejects additional submissions after the configured limit.

Until `CODE_RUNNER_API_KEY` is configured, the function returns HTTP 503 with a setup message. This prevents learner code from being sent to an unconfigured or unspecified third party.
