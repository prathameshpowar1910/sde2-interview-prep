-- FORGE interview practice progress
-- Exercise content is public and versioned in Git; this table stores per-user state only.

create table if not exists public.user_practice_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  exercise_id text not null check (char_length(exercise_id) between 1 and 180),
  status text not null default 'not_started'
    check (status in ('not_started', 'in_progress', 'solved', 'needs_revision')),
  attempts_count integer not null default 0 check (attempts_count >= 0),
  notes text not null default '' check (char_length(notes) <= 10000),
  last_attempt_at timestamptz,
  solved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, exercise_id),
  constraint solved_timestamp_consistent
    check ((status = 'solved' and solved_at is not null) or (status <> 'solved' and solved_at is null))
);

create index if not exists idx_user_practice_progress_user_status
  on public.user_practice_progress (user_id, status);

alter table public.user_practice_progress enable row level security;

drop policy if exists "Users read own practice progress" on public.user_practice_progress;
create policy "Users read own practice progress"
  on public.user_practice_progress for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users insert own practice progress" on public.user_practice_progress;
create policy "Users insert own practice progress"
  on public.user_practice_progress for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users update own practice progress" on public.user_practice_progress;
create policy "Users update own practice progress"
  on public.user_practice_progress for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users delete own practice progress" on public.user_practice_progress;
create policy "Users delete own practice progress"
  on public.user_practice_progress for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.user_practice_progress from anon, authenticated;
grant select, insert, update, delete on public.user_practice_progress to authenticated;
