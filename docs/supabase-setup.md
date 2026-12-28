# FORGE — Supabase setup and integration plan

This project keeps public lesson content in GitHub Pages and stores private learner data in Supabase.

## Architecture

- GitHub repository: shared Markdown lessons and lesson index.
- GitHub Pages: public static frontend.
- Supabase Auth: Google sign-in and sessions.
- Supabase Postgres: profiles, per-user lesson progress and bookmarks.
- Row Level Security (RLS): every private row is scoped to the authenticated user's UUID.

Do not add Google OAuth client secrets, Supabase service-role keys, or other secrets to this public repository.

## 1. Create the Supabase project

1. Create a Supabase project.
2. Open **Project Settings → API** and copy the Project URL and publishable key.
3. Keep the service-role key private. It must never be placed in browser JavaScript.
4. Open **SQL Editor** and run the migration:
   `supabase/migrations/202612280001_initial_progress_schema.sql`.
5. Confirm the four tables exist: `profiles`, `user_lesson_progress`, `user_exercise_progress`, and `user_bookmarks`.

The migration creates a profile when a new Supabase Auth user is created. It enables RLS and grants authenticated users access only to rows whose `user_id` (or profile `id`) matches `auth.uid()`.

## 2. Configure Google sign-in

1. In Google Cloud Console, create/select a project and configure the OAuth consent screen / Google Auth Platform audience for the intended public audience.
2. Create an OAuth client with application type **Web application**.
3. Add this Authorized JavaScript origin:
   `https://prathameshpowar1910.github.io`
4. In Supabase **Authentication → Providers → Google**, enable Google and copy the Supabase callback URL shown there.
5. Add that exact callback URL to the Google OAuth client's **Authorized redirect URIs**.
6. Paste the Google Client ID and Client Secret into the Supabase Google provider configuration. Do not commit either value.
7. In Supabase **Authentication → URL Configuration**:
   - Set the Site URL to `https://prathameshpowar1910.github.io/sde2-interview-prep/`.
   - Add the production URL above to the Redirect URLs allowlist.
   - Add the local development URL only if needed, then remove or restrict it before production.

Google's OAuth callback is the Supabase callback URL, not the GitHub Pages URL. Supabase then redirects the learner back to the configured site URL.

## 3. Browser integration

The current site is plain HTML/CSS/JavaScript. The smallest first implementation can use the Supabase JavaScript v2 client from a pinned CDN release.

The browser needs only:
- Supabase project URL.
- Supabase publishable key (safe to expose in a browser when RLS is correctly configured).

Never use a service-role key in the website.

Initialize one client when the page loads, restore the session with `auth.getSession()`, and subscribe to `auth.onAuthStateChange()`. The Google button calls:

```js
await supabase.auth.signInWithOAuth({
  provider: 'google',
  options: {
    redirectTo: window.location.origin + window.location.pathname
  }
});
```

The redirect target must exactly match an allowed Supabase Redirect URL. On sign-out, call `supabase.auth.signOut()`.

## 4. Progress data contract

Use the lesson's stable slug as the cross-system identifier (for example, `day-01-payment-idempotency`). Do not use array position or display title as the key.

A completion upsert should include the authenticated user's UUID and lesson slug:

```js
const { data: { user } } = await supabase.auth.getUser();

const { error } = await supabase
  .from('user_lesson_progress')
  .upsert({
    user_id: user.id,
    lesson_slug: 'day-01-payment-idempotency',
    status: 'completed',
    last_accessed_at: new Date().toISOString(),
    completed_at: new Date().toISOString()
  }, { onConflict: 'user_id,lesson_slug' });
```

The database trigger normalizes `updated_at` and the completion timestamp. RLS rejects attempts to write a different user's UUID. For an in-progress lesson, write `status: 'in_progress'` and `completed_at: null`.

Bookmarks use the same identity model and a composite key: `(user_id, lesson_slug)`.

The schema includes `time_spent_seconds` as a future metric. Do not treat a browser-reported duration as authoritative. Add a narrowly scoped database function/RPC for atomic increments before shipping time tracking; avoid read-modify-write races and inflated totals.

## 5. Frontend rollout

1. Add a sign-in button and account state to the header.
2. Keep public lesson browsing available without signing in.
3. After sign-in, load the user's progress and bookmarks.
4. Replace the current localStorage completion source with Supabase for signed-in users.
5. Keep localStorage as a guest fallback; do not merge guest progress into an account without an explicit user action.
6. Update dashboard metrics and lesson status from the signed-in user's database rows.
7. Add sign-out and a clear account state.
8. Test two separate Google accounts in separate browser profiles.

## 6. Security and release checks

- RLS must remain enabled on every user-data table.
- Do not create broad `anon` read/write policies for progress, profiles, or bookmarks.
- Never trust a user ID supplied by the browser; RLS compares it with the verified JWT identity.
- Do not put OAuth client secrets or a service-role key in GitHub.
- Test that Account A cannot select, update, or delete Account B's records, even by changing the submitted `user_id`.
- Test anonymous users can read lessons but cannot read or write private learner data.
- Avoid collecting unnecessary profile data. The initial profile stores only a display name.

## Implementation boundary

The SQL migration is the database foundation. It does not create a Supabase project, configure Google OAuth credentials, or connect the live website by itself. Those require the project-specific URL/key and the Google OAuth setup described above.
