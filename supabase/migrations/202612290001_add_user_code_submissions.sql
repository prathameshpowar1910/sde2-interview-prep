create table if not exists public.user_code_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  exercise_id text not null check (char_length(exercise_id) between 1 and 180),
  language text not null default 'java' check (language = 'java'),
  source_code text not null check (char_length(source_code) <= 30000),
  stdin text not null default '' check (char_length(stdin) <= 10000),
  expected_output text not null default '' check (char_length(expected_output) <= 10000),
  stdout text not null default '' check (char_length(stdout) <= 20000),
  stderr text not null default '' check (char_length(stderr) <= 20000),
  compile_output text not null default '' check (char_length(compile_output) <= 20000),
  verdict text not null default 'queued' check (verdict in ('queued','accepted','wrong_answer','compile_error','runtime_error','time_limit','runner_error')),
  execution_time_ms numeric(12,3),
  memory_kb integer check (memory_kb is null or memory_kb >= 0),
  passed boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists user_code_submissions_user_exercise_created_idx
  on public.user_code_submissions(user_id, exercise_id, created_at desc);
alter table public.user_code_submissions enable row level security;
drop policy if exists "Users read own code submissions" on public.user_code_submissions;
create policy "Users read own code submissions" on public.user_code_submissions
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Users insert own code submissions" on public.user_code_submissions;
create policy "Users insert own code submissions" on public.user_code_submissions
  for insert to authenticated with check ((select auth.uid()) = user_id);
grant select, insert on public.user_code_submissions to authenticated;
