-- 六星便當 v5.3：正式前端存取政策 + 超級管理員帳號橋接
-- 不改交易資料；只補 RLS policies 與安全 RPC。

-- ========= lookup/config read =========
drop policy if exists stores_frontend_select on public.stores;
create policy stores_frontend_select on public.stores for select to authenticated
using (
  public.is_active_user()
  and (deleted_at is null or public.is_super_admin())
  and (public.is_super_admin() or public.can_access_store(id,'dashboard','view'))
);

drop policy if exists products_frontend_select on public.products;
create policy products_frontend_select on public.products for select to authenticated
using (public.is_active_user() and (deleted_at is null or public.is_super_admin()));

drop policy if exists units_frontend_select on public.units;
create policy units_frontend_select on public.units for select to authenticated
using (public.is_active_user() and (deleted_at is null or public.is_super_admin()));

drop policy if exists purchase_categories_frontend_select on public.purchase_categories;
create policy purchase_categories_frontend_select on public.purchase_categories for select to authenticated
using (public.is_active_user() and (deleted_at is null or public.is_super_admin()));

drop policy if exists suppliers_frontend_select on public.suppliers;
create policy suppliers_frontend_select on public.suppliers for select to authenticated
using (public.is_active_user() and (deleted_at is null or public.is_super_admin()));

drop policy if exists employee_types_frontend_select on public.employee_types;
create policy employee_types_frontend_select on public.employee_types for select to authenticated
using (public.is_active_user() and (deleted_at is null or public.is_super_admin()));

drop policy if exists positions_frontend_select on public.positions;
create policy positions_frontend_select on public.positions for select to authenticated
using (public.is_active_user() and (deleted_at is null or public.is_super_admin()));

drop policy if exists shifts_frontend_select on public.shifts;
create policy shifts_frontend_select on public.shifts for select to authenticated
using (public.is_active_user() and (deleted_at is null or public.is_super_admin()));

drop policy if exists variable_cost_categories_frontend_select on public.variable_cost_categories;
create policy variable_cost_categories_frontend_select on public.variable_cost_categories for select to authenticated
using (public.is_active_user() and (deleted_at is null or public.is_super_admin()));

drop policy if exists product_unit_conversions_frontend_select on public.product_unit_conversions;
create policy product_unit_conversions_frontend_select on public.product_unit_conversions for select to authenticated
using (public.is_active_user() and (deleted_at is null or public.is_super_admin()));

drop policy if exists app_settings_frontend_select on public.app_settings;
create policy app_settings_frontend_select on public.app_settings for select to authenticated
using (public.is_active_user() and (is_public or public.is_super_admin() or setting_key='system'));

drop policy if exists roles_frontend_select on public.roles;
create policy roles_frontend_select on public.roles for select to authenticated
using (public.is_active_user() and (deleted_at is null or public.is_super_admin()));

drop policy if exists permissions_frontend_select on public.permissions;
create policy permissions_frontend_select on public.permissions for select to authenticated
using (public.is_active_user() and (deleted_at is null or public.is_super_admin()));

drop policy if exists role_permissions_frontend_select on public.role_permissions;
create policy role_permissions_frontend_select on public.role_permissions for select to authenticated
using (public.is_active_user());

drop policy if exists profiles_frontend_select on public.profiles;
create policy profiles_frontend_select on public.profiles for select to authenticated
using (id=auth.uid() or public.is_super_admin());

drop policy if exists profile_store_access_frontend_select on public.profile_store_access;
create policy profile_store_access_frontend_select on public.profile_store_access for select to authenticated
using (profile_id=auth.uid() or public.is_super_admin());

drop policy if exists labor_cost_rules_frontend_select on public.labor_cost_rules;
create policy labor_cost_rules_frontend_select on public.labor_cost_rules for select to authenticated
using (public.is_active_user() and (deleted_at is null or public.is_super_admin()));

drop policy if exists employee_comp_history_frontend_select on public.employee_compensation_history;
create policy employee_comp_history_frontend_select on public.employee_compensation_history for select to authenticated
using (
  public.is_super_admin()
  or exists (
    select 1 from public.employees e
    where e.id=employee_id and public.can_access_employee(e.id,e.primary_store_id,'view')
  )
);

-- ========= super-admin config management =========
do $$
declare t text;
begin
  foreach t in array array[
    'stores','products','units','purchase_categories','suppliers','employee_types','positions','shifts',
    'variable_cost_categories','product_unit_conversions','app_settings','roles','permissions','role_permissions',
    'profiles','profile_store_access'
  ]
  loop
    execute format('drop policy if exists %I on public.%I', t||'_superadmin_all', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_super_admin()) with check (public.is_super_admin())', t||'_superadmin_all', t);
  end loop;
end $$;

-- Labor-rule write: super admin or employee updater for employee-scoped rules.
drop policy if exists labor_cost_rules_frontend_insert on public.labor_cost_rules;
create policy labor_cost_rules_frontend_insert on public.labor_cost_rules for insert to authenticated
with check (
  public.is_super_admin()
  or (
    rule_scope='employee' and employee_id is not null
    and exists(select 1 from public.employees e where e.id=employee_id and public.can_access_employee(e.id,e.primary_store_id,'update'))
  )
);

drop policy if exists labor_cost_rules_frontend_update on public.labor_cost_rules;
create policy labor_cost_rules_frontend_update on public.labor_cost_rules for update to authenticated
using (
  public.is_super_admin()
  or (
    rule_scope='employee' and employee_id is not null
    and exists(select 1 from public.employees e where e.id=employee_id and public.can_access_employee(e.id,e.primary_store_id,'update'))
  )
)
with check (
  public.is_super_admin()
  or (
    rule_scope='employee' and employee_id is not null
    and exists(select 1 from public.employees e where e.id=employee_id and public.can_access_employee(e.id,e.primary_store_id,'update'))
  )
);

drop policy if exists employee_comp_history_frontend_insert on public.employee_compensation_history;
create policy employee_comp_history_frontend_insert on public.employee_compensation_history for insert to authenticated
with check (
  public.is_super_admin()
  or exists(select 1 from public.employees e where e.id=employee_id and public.can_access_employee(e.id,e.primary_store_id,'update'))
);

drop policy if exists employee_comp_history_frontend_update on public.employee_compensation_history;
create policy employee_comp_history_frontend_update on public.employee_compensation_history for update to authenticated
using (
  public.is_super_admin()
  or exists(select 1 from public.employees e where e.id=employee_id and public.can_access_employee(e.id,e.primary_store_id,'update'))
)
with check (
  public.is_super_admin()
  or exists(select 1 from public.employees e where e.id=employee_id and public.can_access_employee(e.id,e.primary_store_id,'update'))
);

-- ========= Admin account RPCs =========
create or replace function public.admin_list_accounts()
returns jsonb
language plpgsql
stable
security definer
set search_path=public,auth,pg_temp
as $$
declare v_result jsonb;
begin
  if auth.uid() is null or not public.is_super_admin() then raise exception '只有超級管理員可以查看帳號'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',u.id,
    'email',u.email,
    'role',r.code,
    'active',coalesce(p.is_active,false) and p.deleted_at is null,
    'employee_id',e.id,
    'store_ids',coalesce((select jsonb_agg(psa.store_id order by psa.is_primary desc,psa.created_at) from public.profile_store_access psa where psa.profile_id=u.id),'[]'::jsonb)
  ) order by u.email),'[]'::jsonb)
  into v_result
  from auth.users u
  left join public.profiles p on p.id=u.id
  left join public.roles r on r.id=p.role_id
  left join public.employees e on e.profile_id=u.id and e.deleted_at is null;
  return v_result;
end;$$;
revoke all on function public.admin_list_accounts() from public;
grant execute on function public.admin_list_accounts() to authenticated;

create or replace function public.admin_save_account(
  p_user_id uuid,
  p_role_code text,
  p_active boolean,
  p_employee_id uuid default null,
  p_store_ids jsonb default '[]'::jsonb
)
returns void
language plpgsql
security definer
set search_path=public,auth,pg_temp
as $$
declare v_role_id uuid; v_store_id uuid; v_first boolean:=true;
begin
  if auth.uid() is null or not public.is_super_admin() then raise exception '只有超級管理員可以修改帳號'; end if;
  select id into v_role_id from public.roles where code=p_role_code and deleted_at is null and is_active=true limit 1;
  if v_role_id is null then raise exception '無效角色'; end if;
  update public.profiles set role_id=v_role_id,is_active=coalesce(p_active,true),deleted_at=null where id=p_user_id;
  if not found then
    insert into public.profiles(id,full_name,role_id,is_active)
    select p_user_id,coalesce(nullif(split_part(u.email,'@',1),''),'使用者'),v_role_id,coalesce(p_active,true) from auth.users u where u.id=p_user_id;
  end if;
  update public.employees set profile_id=null where profile_id=p_user_id and (p_employee_id is null or id<>p_employee_id);
  if p_employee_id is not null then update public.employees set profile_id=p_user_id where id=p_employee_id and deleted_at is null; end if;
  delete from public.profile_store_access where profile_id=p_user_id;
  if jsonb_typeof(coalesce(p_store_ids,'[]'::jsonb))='array' then
    for v_store_id in select value::text::uuid from jsonb_array_elements_text(coalesce(p_store_ids,'[]'::jsonb)) loop
      insert into public.profile_store_access(profile_id,store_id,is_primary) values(p_user_id,v_store_id,v_first) on conflict(profile_id,store_id) do update set is_primary=excluded.is_primary;
      v_first:=false;
    end loop;
  end if;
end;$$;
revoke all on function public.admin_save_account(uuid,text,boolean,uuid,jsonb) from public;
grant execute on function public.admin_save_account(uuid,text,boolean,uuid,jsonb) to authenticated;

create or replace function public.admin_delete_account(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path=public,auth,pg_temp
as $$
begin
  if auth.uid() is null or not public.is_super_admin() then raise exception '只有超級管理員可以刪除帳號'; end if;
  if p_user_id=auth.uid() then raise exception '不能刪除目前登入中的超級管理員帳號'; end if;
  delete from auth.users where id=p_user_id;
end;$$;
revoke all on function public.admin_delete_account(uuid) from public;
grant execute on function public.admin_delete_account(uuid) to authenticated;
