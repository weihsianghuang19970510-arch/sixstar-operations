-- 六星便當 V5：超級管理員可設定角色權限 / 資料範圍
-- 在既有 schema.sql 執行完成後，再執行本檔即可。

create or replace function public.default_permission(p_role text, p_module text, p_action text)
returns boolean language plpgsql immutable as $$
begin
  if p_role = 'super_admin' then return true; end if;
  if p_action = 'view' then
    if p_role = 'employee' then return p_module in ('dashboard','business','purchases','waste','variableCosts','schedule'); end if;
    if p_role in ('manager','admin') then return p_module in ('dashboard','business','purchases','waste','fixedCosts','variableCosts','people','schedule'); end if;
  end if;
  if p_action in ('create','update') then
    if p_role = 'employee' then return p_module in ('business','purchases','waste','variableCosts'); end if;
    if p_role = 'manager' then return p_module in ('business','purchases','waste','fixedCosts','variableCosts','schedule'); end if;
    if p_role = 'admin' then return p_module in ('business','purchases','waste','fixedCosts','variableCosts','people','schedule'); end if;
  end if;
  if p_action = 'delete' then
    return p_role = 'admin' and p_module in ('business','purchases','waste','fixedCosts','variableCosts','schedule');
  end if;
  if p_action = 'export' then
    return p_role in ('manager','admin') and p_module in ('dashboard','business','purchases','waste','fixedCosts','variableCosts','schedule')
      or (p_role='admin' and p_module='people');
  end if;
  return false;
end;
$$;

create or replace function public.permission_allowed(p_module text, p_action text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  r text;
  configured text;
begin
  r := public.current_role();
  if r = 'super_admin' then return true; end if;
  select value #>> array['rolePermissions', r, p_module, p_action]
    into configured from public.app_settings where key='system';
  if configured is null then return public.default_permission(r,p_module,p_action); end if;
  return configured::boolean;
end;
$$;

create or replace function public.current_data_scope()
returns text language plpgsql stable security definer set search_path = public as $$
declare
  r text;
  configured text;
begin
  r := public.current_role();
  if r='super_admin' then return 'all'; end if;
  select value #>> array['dataScopes', r] into configured from public.app_settings where key='system';
  if configured is not null then return configured; end if;
  if r='admin' then return 'authorized'; end if;
  if r='manager' then return 'store'; end if;
  return 'own';
end;
$$;

create or replace function public.can_access_store(p_store_id text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.current_role()='super_admin'
    or public.current_data_scope()='all'
    or exists (
      select 1 from public.user_store_access usa
      where usa.user_id=auth.uid() and usa.store_id=p_store_id
    );
$$;

-- 營業紀錄
drop policy if exists "business store read" on public.business_records;
drop policy if exists "business store insert" on public.business_records;
drop policy if exists "business store update" on public.business_records;
create policy "business store read" on public.business_records for select to authenticated using (public.permission_allowed('business','view') and public.can_access_store(store_id));
create policy "business store insert" on public.business_records for insert to authenticated with check (public.permission_allowed('business','create') and public.can_access_store(store_id));
create policy "business store update" on public.business_records for update to authenticated using ((public.permission_allowed('business','update') or public.permission_allowed('business','delete')) and public.can_access_store(store_id)) with check ((public.permission_allowed('business','update') or public.permission_allowed('business','delete')) and public.can_access_store(store_id));

-- 進貨
drop policy if exists "purchases store read" on public.purchases;
drop policy if exists "purchases store insert" on public.purchases;
drop policy if exists "purchases store update" on public.purchases;
create policy "purchases store read" on public.purchases for select to authenticated using (public.permission_allowed('purchases','view') and public.can_access_store(store_id));
create policy "purchases store insert" on public.purchases for insert to authenticated with check (public.permission_allowed('purchases','create') and public.can_access_store(store_id));
create policy "purchases store update" on public.purchases for update to authenticated using ((public.permission_allowed('purchases','update') or public.permission_allowed('purchases','delete')) and public.can_access_store(store_id)) with check ((public.permission_allowed('purchases','update') or public.permission_allowed('purchases','delete')) and public.can_access_store(store_id));

-- 報廢
drop policy if exists "waste store read" on public.waste_records;
drop policy if exists "waste store insert" on public.waste_records;
drop policy if exists "waste store update" on public.waste_records;
create policy "waste store read" on public.waste_records for select to authenticated using (public.permission_allowed('waste','view') and public.can_access_store(store_id));
create policy "waste store insert" on public.waste_records for insert to authenticated with check (public.permission_allowed('waste','create') and public.can_access_store(store_id));
create policy "waste store update" on public.waste_records for update to authenticated using ((public.permission_allowed('waste','update') or public.permission_allowed('waste','delete')) and public.can_access_store(store_id)) with check ((public.permission_allowed('waste','update') or public.permission_allowed('waste','delete')) and public.can_access_store(store_id));

-- 固定成本
drop policy if exists "fixed store read" on public.fixed_costs;
drop policy if exists "fixed store insert" on public.fixed_costs;
drop policy if exists "fixed store update" on public.fixed_costs;
create policy "fixed store read" on public.fixed_costs for select to authenticated using (public.permission_allowed('fixedCosts','view') and public.can_access_store(store_id));
create policy "fixed store insert" on public.fixed_costs for insert to authenticated with check (public.permission_allowed('fixedCosts','create') and public.can_access_store(store_id));
create policy "fixed store update" on public.fixed_costs for update to authenticated using ((public.permission_allowed('fixedCosts','update') or public.permission_allowed('fixedCosts','delete')) and public.can_access_store(store_id)) with check ((public.permission_allowed('fixedCosts','update') or public.permission_allowed('fixedCosts','delete')) and public.can_access_store(store_id));

-- 變動成本
drop policy if exists "variable store read" on public.variable_costs;
drop policy if exists "variable store insert" on public.variable_costs;
drop policy if exists "variable store update" on public.variable_costs;
create policy "variable store read" on public.variable_costs for select to authenticated using (public.permission_allowed('variableCosts','view') and public.can_access_store(store_id));
create policy "variable store insert" on public.variable_costs for insert to authenticated with check (public.permission_allowed('variableCosts','create') and public.can_access_store(store_id));
create policy "variable store update" on public.variable_costs for update to authenticated using ((public.permission_allowed('variableCosts','update') or public.permission_allowed('variableCosts','delete')) and public.can_access_store(store_id)) with check ((public.permission_allowed('variableCosts','update') or public.permission_allowed('variableCosts','delete')) and public.can_access_store(store_id));

-- 人員 / 排班
drop policy if exists "employees scoped read" on public.employees;
drop policy if exists "employees admin write" on public.employees;
drop policy if exists "employees permission write" on public.employees;
create policy "employees scoped read" on public.employees for select to authenticated using (public.permission_allowed('people','view') and (public.current_data_scope()='all' or public.can_access_store(primary_store_id) or id=public.current_employee_id()));
create policy "employees permission write" on public.employees for all to authenticated using ((public.permission_allowed('people','update') or public.permission_allowed('people','delete')) and (public.current_data_scope()='all' or public.can_access_store(primary_store_id))) with check ((public.permission_allowed('people','create') or public.permission_allowed('people','update')) and (public.current_data_scope()='all' or public.can_access_store(primary_store_id)));

drop policy if exists "schedules scoped read" on public.schedules;
drop policy if exists "schedules managers write" on public.schedules;
drop policy if exists "schedules managers update" on public.schedules;
drop policy if exists "schedules permission insert" on public.schedules;
drop policy if exists "schedules permission update" on public.schedules;
create policy "schedules scoped read" on public.schedules for select to authenticated using (public.permission_allowed('schedule','view') and (public.can_access_store(store_id) or employee_id=public.current_employee_id()));
create policy "schedules permission insert" on public.schedules for insert to authenticated with check (public.permission_allowed('schedule','create') and public.can_access_store(store_id));
create policy "schedules permission update" on public.schedules for update to authenticated using ((public.permission_allowed('schedule','update') or public.permission_allowed('schedule','delete')) and public.can_access_store(store_id)) with check ((public.permission_allowed('schedule','update') or public.permission_allowed('schedule','delete')) and public.can_access_store(store_id));

-- 針對 soft-delete 的 UPDATE 額外檢查 delete 權限。
create or replace function public.guard_soft_delete_permission()
returns trigger language plpgsql security definer set search_path=public as $$
declare module_name text;
begin
  module_name := tg_argv[0];
  if old.deleted_at is null and new.deleted_at is not null and not public.permission_allowed(module_name,'delete') then
    raise exception 'Permission denied: delete %', module_name;
  end if;
  return new;
end;
$$;

do $$
declare item record;
begin
  for item in select * from (values
    ('business_records','business'),('purchases','purchases'),('waste_records','waste'),('fixed_costs','fixedCosts'),
    ('variable_costs','variableCosts'),('employees','people'),('schedules','schedule')
  ) as t(table_name,module_name)
  loop
    execute format('drop trigger if exists permission_delete_%I on public.%I', item.table_name, item.table_name);
    execute format('create trigger permission_delete_%I before update on public.%I for each row execute procedure public.guard_soft_delete_permission(%L)', item.table_name, item.table_name, item.module_name);
  end loop;
end $$;
