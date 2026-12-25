-- 使用說明的問答，每天上限另外算
alter table public.voice_usage drop constraint voice_usage_kind_check;
alter table public.voice_usage add constraint voice_usage_kind_check
  check (kind in ('transcribe', 'live', 'plan', 'brochure', 'help'));

create or replace function public.reserve_voice(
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
      and case when for_kind in ('live', 'brochure', 'help') then u.kind = for_kind
        else u.kind in ('transcribe', 'plan') end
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
