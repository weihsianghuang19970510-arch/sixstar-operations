-- Applied to the Six Star project as migration schedule_day_settings on 2026-10-07.
-- Store/day presentation settings are separate from employee shifts, so a closed
-- day can still contain work schedules.
create table public.schedule_day_settings (
  store_id uuid not null references public.stores(id),
  work_date date not null,
  is_closed boolean not null default false,
  meal_time text not null default '' check (char_length(meal_time) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (store_id, work_date)
);
alter table public.schedule_day_settings enable row level security;
revoke all on public.schedule_day_settings from anon, authenticated;
grant select, insert, update on public.schedule_day_settings to authenticated;
create policy schedule_day_settings_select on public.schedule_day_settings
  for select to authenticated
  using (public.can_access_store(store_id, 'schedule', 'view'));
create policy schedule_day_settings_insert on public.schedule_day_settings
  for insert to authenticated
  with check (public.can_access_store(store_id, 'schedule', 'create'));
create policy schedule_day_settings_update on public.schedule_day_settings
  for update to authenticated
  using (public.can_access_store(store_id, 'schedule', 'update'))
  with check (public.can_access_store(store_id, 'schedule', 'update'));
