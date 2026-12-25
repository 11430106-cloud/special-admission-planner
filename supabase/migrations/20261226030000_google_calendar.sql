-- 每人連結一個 Google 日曆；授權憑證只有 Edge Function 讀得到
create table public.google_calendar (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  refresh_token text not null
);

alter table public.google_calendar enable row level security;
revoke all on public.google_calendar from public, anon, authenticated;
grant all on public.google_calendar to service_role;
grant select (user_id, email) on public.google_calendar to authenticated;

create policy "只看得到自己的連結" on public.google_calendar
  for select to authenticated using (user_id = (select auth.uid()));
