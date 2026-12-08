-- Lost & Found AI Detective: shared rate limiter
-- Run after 001-004. Safe to re-run.
-- In-memory counters reset per serverless instance; this table is shared
-- by every instance. Only the server (service role) can call the function.

create table if not exists public.rate_limits (
  key        text primary key,
  count      int not null default 0,
  reset_at   timestamptz not null
);
alter table public.rate_limits enable row level security;
-- No policies: server only.

-- Atomically counts one hit for `p_key` and returns true while the caller is
-- within `p_max` hits per `p_window_seconds`.
create or replace function public.hit_rate_limit(p_key text, p_max int, p_window_seconds int)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
begin
  insert into public.rate_limits as r (key, count, reset_at)
  values (p_key, 1, now() + make_interval(secs => p_window_seconds))
  on conflict (key) do update
    set count    = case when r.reset_at < now() then 1 else r.count + 1 end,
        reset_at = case when r.reset_at < now() then now() + make_interval(secs => p_window_seconds) else r.reset_at end
  returning count into v_count;
  return v_count <= p_max;
end;
$$;

revoke all on function public.hit_rate_limit(text, int, int) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text, int, int) to service_role;
