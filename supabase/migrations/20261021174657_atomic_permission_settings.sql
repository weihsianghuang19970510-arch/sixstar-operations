-- Persist the visible permission matrix and the RLS permission rows atomically.
create or replace function public.save_system_settings(p_value jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  old_value jsonb;
  role_row record;
  permission_row record;
  client_module text;
  scope_key text;
  allowed_value boolean;
begin
  if auth.uid() is null or not public.is_active_user() then raise exception '帳號未啟用'; end if;
  if not public.is_super_admin() and not public.has_permission('settings','update') then
    raise exception '沒有修改系統設定的權限';
  end if;
  select value into old_value from public.app_settings where setting_key='system' for update;
  if old_value is null then raise exception '找不到系統設定'; end if;
  if not public.is_super_admin() and (
    p_value->'rolePermissions' is distinct from old_value->'rolePermissions'
    or p_value->'dataScopes' is distinct from old_value->'dataScopes'
  ) then raise exception '只有超級管理員可以調整角色權限'; end if;
  update public.app_settings set value=p_value,updated_at=now() where setting_key='system';
  if public.is_super_admin() then
    for role_row in select id,code from public.roles where code in ('employee','manager','admin') and deleted_at is null loop
      scope_key := case p_value->'dataScopes'->>role_row.code
        when 'own' then 'self'
        when 'store' then 'own_store'
        when 'authorized' then 'assigned_stores'
        when 'all' then 'all'
        else 'none' end;
      for permission_row in select id,module_key,action_key from public.permissions where deleted_at is null loop
        client_module := case permission_row.module_key
          when 'business_records' then 'business'
          when 'waste_records' then 'waste'
          when 'fixed_costs' then 'fixedCosts'
          when 'variable_costs' then 'variableCosts'
          when 'employees' then 'people'
          when 'schedules' then 'schedule'
          when 'permissions_admin' then 'accounts'
          else permission_row.module_key end;
        allowed_value := coalesce((p_value->'rolePermissions'->role_row.code->client_module->>permission_row.action_key)::boolean,false);
        insert into public.role_permissions(role_id,permission_id,allowed,data_scope)
        values(role_row.id,permission_row.id,allowed_value,scope_key)
        on conflict(role_id,permission_id) do update set allowed=excluded.allowed,data_scope=excluded.data_scope;
      end loop;
    end loop;
  end if;
  return p_value;
end $$;
grant execute on function public.save_system_settings(jsonb) to authenticated;
