create table public.voice_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('transcribe', 'plan')),
  -- 呼叫前先記上限，完成後改成實際花費
  cost_usd numeric(10, 6) not null check (cost_usd >= 0),
  created_at timestamptz not null default now()
);

create index voice_usage_created_at_idx on public.voice_usage (created_at);

-- 只給 Edge Functions 用
alter table public.voice_usage enable row level security;
revoke all on public.voice_usage from public, anon, authenticated;
grant all on public.voice_usage to service_role;

create function public.reserve_voice(
  for_user uuid,
  for_kind text,
  max_cost numeric,
  month_limit numeric,
  day_limit integer
)
returns table (id bigint, refused text)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  now_tw timestamp := now() at time zone 'Asia/Taipei';
  new_id bigint;
begin
  -- 同時進來的呼叫排隊算，總額才不會超過
  perform pg_advisory_xact_lock(116);

  if (
    select count(*) from public.voice_usage u
    where u.user_id = for_user
      and u.created_at >= date_trunc('day', now_tw) at time zone 'Asia/Taipei'
  ) >= day_limit then
    return query select null::bigint, 'day';
    return;
  end if;

  if (
    select coalesce(sum(u.cost_usd), 0) from public.voice_usage u
    where u.created_at >= date_trunc('month', now_tw) at time zone 'Asia/Taipei'
  ) + max_cost > month_limit then
    return query select null::bigint, 'month';
    return;
  end if;

  insert into public.voice_usage as u (user_id, kind, cost_usd)
  values (for_user, for_kind, max_cost)
  returning u.id into new_id;
  return query select new_id, null::text;
end;
$$;

revoke execute on function public.reserve_voice(uuid, text, numeric, numeric, integer)
  from public, anon, authenticated;
grant execute on function public.reserve_voice(uuid, text, numeric, numeric, integer)
  to service_role;
