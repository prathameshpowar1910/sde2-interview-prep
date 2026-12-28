create table if not exists public.code_execution_rate_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  window_start timestamptz not null,
  run_count integer not null default 0 check (run_count >= 0),
  primary key (user_id, window_start)
);

alter table public.code_execution_rate_limits enable row level security;
revoke all on public.code_execution_rate_limits from anon, authenticated;

create or replace function public.consume_code_execution_quota(p_limit integer default 30)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_window timestamptz := date_trunc('hour', now());
  v_count integer;
begin
  if v_user_id is null or p_limit < 1 or p_limit > 100 then
    return false;
  end if;

  insert into public.code_execution_rate_limits(user_id, window_start, run_count)
  values (v_user_id, v_window, 1)
  on conflict (user_id, window_start)
  do update set run_count = public.code_execution_rate_limits.run_count + 1
    where public.code_execution_rate_limits.run_count < p_limit
  returning run_count into v_count;

  return v_count is not null;
end;
$$;

revoke all on function public.consume_code_execution_quota(integer) from public, anon;
grant execute on function public.consume_code_execution_quota(integer) to authenticated;
