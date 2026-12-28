-- FORGE initial multi-user progress schema
-- Apply in the Supabase SQL Editor or as a Supabase migration.
-- Lesson content remains in GitHub; lesson_slug is the stable content identifier.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Learner'
    check (char_length(display_name) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_lesson_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  lesson_slug text not null
    check (char_length(lesson_slug) between 1 and 160),
  status text not null default 'in_progress'
    check (status in ('in_progress', 'completed')),
  last_accessed_at timestamptz not null default now(),
  completed_at timestamptz,
  time_spent_seconds bigint not null default 0
    check (time_spent_seconds >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, lesson_slug),
  constraint completed_timestamp_consistent
    check (
      (status = 'completed' and completed_at is not null)
      or (status = 'in_progress' and completed_at is null)
    )
);

create index if not exists idx_user_lesson_progress_user_status
  on public.user_lesson_progress (user_id, status);

create table if not exists public.user_bookmarks (
  user_id uuid not null references auth.users (id) on delete cascade,
  lesson_slug text not null
    check (char_length(lesson_slug) between 1 and 160),
  created_at timestamptz not null default now(),
  primary key (user_id, lesson_slug)
);

create index if not exists idx_user_bookmarks_user_created
  on public.user_bookmarks (user_id, created_at desc);

create table if not exists public.user_exercise_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  lesson_slug text not null
    check (char_length(lesson_slug) between 1 and 160),
  exercise_key text not null
    check (char_length(exercise_key) between 1 and 100),
  is_completed boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, lesson_slug, exercise_key)
);

create index if not exists idx_user_exercise_progress_user_lesson
  on public.user_exercise_progress (user_id, lesson_slug);

-- Keep the profile bootstrap function outside exposed schemas.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- Create a private profile automatically when Supabase Auth creates a user.
create or replace function private.handle_new_forge_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  profile_name text;
begin
  profile_name := coalesce(
    nullif(left(new.raw_user_meta_data ->> 'full_name', 80), ''),
    nullif(left(new.raw_user_meta_data ->> 'name', 80), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Learner'
  );

  insert into public.profiles (id, display_name)
  values (new.id, profile_name)
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function private.handle_new_forge_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_forge on auth.users;
create trigger on_auth_user_created_forge
  after insert on auth.users
  for each row execute procedure private.handle_new_forge_user();

create or replace function public.set_forge_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists set_profiles_updated_at on public.profiles;
create trigger set_profiles_updated_at
  before update on public.profiles
  for each row execute procedure public.set_forge_updated_at();

-- Keep completion timestamps consistent with the status.
create or replace function public.set_forge_progress_timestamps()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.last_accessed_at := coalesce(new.last_accessed_at, now());

  if new.status = 'completed' then
    new.completed_at := coalesce(new.completed_at, now());
  else
    new.completed_at := null;
  end if;

  return new;
end;
$$;

drop trigger if exists set_exercise_updated_at on public.user_exercise_progress;
create trigger set_exercise_updated_at
  before update on public.user_exercise_progress
  for each row execute procedure public.set_forge_updated_at();

drop trigger if exists set_progress_timestamps on public.user_lesson_progress;
create trigger set_progress_timestamps
  before insert or update on public.user_lesson_progress
  for each row execute procedure public.set_forge_progress_timestamps();

-- Private by default: the browser can only access rows belonging to its JWT user.
alter table public.profiles enable row level security;
alter table public.user_lesson_progress enable row level security;
alter table public.user_bookmarks enable row level security;
alter table public.user_exercise_progress enable row level security;

drop policy if exists "Users read own profile" on public.profiles;
create policy "Users read own profile"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "Users read own lesson progress" on public.user_lesson_progress;
create policy "Users read own lesson progress"
  on public.user_lesson_progress for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users insert own lesson progress" on public.user_lesson_progress;
create policy "Users insert own lesson progress"
  on public.user_lesson_progress for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users update own lesson progress" on public.user_lesson_progress;
create policy "Users update own lesson progress"
  on public.user_lesson_progress for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users delete own lesson progress" on public.user_lesson_progress;
create policy "Users delete own lesson progress"
  on public.user_lesson_progress for delete to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users read own bookmarks" on public.user_bookmarks;
create policy "Users read own bookmarks"
  on public.user_bookmarks for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users add own bookmarks" on public.user_bookmarks;
create policy "Users add own bookmarks"
  on public.user_bookmarks for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users remove own bookmarks" on public.user_bookmarks;
create policy "Users remove own bookmarks"
  on public.user_bookmarks for delete to authenticated
  using ((select auth.uid()) = user_id);


drop policy if exists "Users read own exercise progress" on public.user_exercise_progress;
create policy "Users read own exercise progress"
  on public.user_exercise_progress for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users insert own exercise progress" on public.user_exercise_progress;
create policy "Users insert own exercise progress"
  on public.user_exercise_progress for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users update own exercise progress" on public.user_exercise_progress;
create policy "Users update own exercise progress"
  on public.user_exercise_progress for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users delete own exercise progress" on public.user_exercise_progress;
create policy "Users delete own exercise progress"
  on public.user_exercise_progress for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Do not expose these tables to anonymous visitors.
revoke all on public.profiles from anon, authenticated;
revoke all on public.user_lesson_progress from anon, authenticated;
revoke all on public.user_bookmarks from anon, authenticated;
revoke all on public.user_exercise_progress from anon, authenticated;

grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

grant select, insert, update, delete
  on public.user_lesson_progress to authenticated;
grant select, insert, delete
  on public.user_bookmarks to authenticated;
grant select, insert, update, delete
  on public.user_exercise_progress to authenticated;
