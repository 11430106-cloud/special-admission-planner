create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- src/state/profile.ts 的 Profile，上限同 MAX_BYTES
  data jsonb not null check (
    jsonb_typeof(data) = 'object'
    and data @> '{"app": "special-admission-planner", "version": 3}'
    and octet_length(data::text) <= 5 * 1024 * 1024
  ),
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default now()
);

create table public.change_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null check (source in ('manual', 'voice', 'import')),
  before_revision integer not null,
  -- 復原時寫回的內容，第一次上傳沒有前一版
  before_data jsonb,
  actions jsonb,
  created_at timestamptz not null default now()
);

create index change_log_user_id_id_idx on public.change_log (user_id, id desc);

alter table public.profiles enable row level security;
alter table public.change_log enable row level security;

create policy "read own profile" on public.profiles
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "read own change log" on public.change_log
  for select to authenticated
  using ((select auth.uid()) = user_id);

-- 寫入只走 save_profile
revoke all on public.profiles, public.change_log from public, anon, authenticated;
grant select on public.profiles, public.change_log to authenticated;
grant all on public.profiles, public.change_log to service_role;

create function public.save_profile(data jsonb, expected_revision integer)
returns table (saved boolean, profile jsonb, revision integer, updated_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  before public.profiles;
  written public.profiles;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  select * into before from public.profiles p where p.user_id = uid for update;

  if not found and expected_revision = 0 then
    insert into public.profiles as p (user_id, data)
    values (uid, save_profile.data)
    on conflict (user_id) do nothing
    returning * into written;
  elsif before.revision = expected_revision then
    update public.profiles p
    set data = save_profile.data,
        revision = p.revision + 1,
        updated_at = now()
    where p.user_id = uid
    returning * into written;
  end if;

  if written.user_id is null then
    return query
      select false, p.data, p.revision, p.updated_at
      from public.profiles p where p.user_id = uid;
    -- 雲端沒有資料，但呼叫端以為有
    if not found then
      return query select false, null::jsonb, 0, null::timestamptz;
    end if;
    return;
  end if;

  insert into public.change_log (user_id, source, before_revision, before_data)
  values (uid, 'manual', expected_revision, before.data);

  -- 每人只留最近 10 筆，避免完整內容一直累積
  delete from public.change_log c
  where c.user_id = uid
    and c.id not in (
      select k.id from public.change_log k
      where k.user_id = uid order by k.id desc limit 10
    );

  return query select true, written.data, written.revision, written.updated_at;
end;
$$;

revoke execute on function public.save_profile(jsonb, integer) from public, anon;
grant execute on function public.save_profile(jsonb, integer) to authenticated;

alter publication supabase_realtime add table public.profiles;
