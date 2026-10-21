-- Every waste reason is an inventory loss; leave the reason extensible.
alter table public.waste_records drop constraint if exists waste_records_reason_check;
alter table public.waste_records add constraint waste_records_reason_check
  check (reason is not null and length(btrim(reason)) > 0);

-- Master-data permissions follow the settings delegation matrix.
do $$
declare table_name text;
begin
  foreach table_name in array array['products','stores','suppliers','units','purchase_categories','variable_cost_categories'] loop
    execute format('create policy %I on public.%I for insert to authenticated with check (has_permission(''settings'', ''create''))', table_name || '_delegated_insert', table_name);
    execute format('create policy %I on public.%I for update to authenticated using (has_permission(''settings'', ''update'') or has_permission(''settings'', ''delete'')) with check (has_permission(''settings'', ''update'') or has_permission(''settings'', ''delete''))', table_name || '_delegated_update', table_name);
    execute format('create policy %I on public.%I for delete to authenticated using (has_permission(''settings'', ''delete''))', table_name || '_delegated_delete', table_name);
    execute format('grant select, insert, update, delete on public.%I to authenticated', table_name);
  end loop;
end $$;

-- A settings editor must never grant their own role additional privileges.
create or replace function public.guard_app_settings_delegation()
returns trigger language plpgsql security invoker as $$
begin
  if not public.is_super_admin() and (
    new.value->'rolePermissions' is distinct from old.value->'rolePermissions'
    or new.value->'dataScopes' is distinct from old.value->'dataScopes'
  ) then
    raise exception 'Only a super administrator may change the permission matrix';
  end if;
  return new;
end $$;
create trigger trg_guard_app_settings_delegation before update on public.app_settings
  for each row execute function public.guard_app_settings_delegation();

-- Soft deletion is an UPDATE in PostgREST. Allow either action through RLS,
-- then distinguish the actual action in a trigger.
create or replace function public.guard_delegated_update()
returns trigger language plpgsql security invoker as $$
declare
  module_key text := tg_argv[0];
  action_key text;
  old_store uuid;
  new_store uuid;
  allowed boolean;
begin
  if public.is_super_admin() then return new; end if;
  if old.deleted_at is not null and new.deleted_at is null then
    raise exception 'Only a super administrator may restore deleted records';
  end if;
  action_key := case when old.deleted_at is null and new.deleted_at is not null then 'delete' else 'update' end;
  if tg_table_name = 'suppliers' then
    allowed := public.has_permission('settings', action_key);
  elsif tg_table_name = 'employees' then
    allowed := public.can_access_employee(old.id, old.primary_store_id, action_key)
      and public.can_access_employee(new.id, new.primary_store_id, action_key);
  elsif tg_table_name = 'schedules' then
    allowed := public.can_access_schedule(old.employee_id, old.store_id, action_key)
      and public.can_access_schedule(new.employee_id, new.store_id, action_key);
  else
    old_store := old.store_id;
    new_store := new.store_id;
    allowed := public.can_access_store(old_store, module_key, action_key)
      and public.can_access_store(new_store, module_key, action_key);
  end if;
  if not coalesce(allowed, false) then raise exception 'Permission denied for % on %', action_key, tg_table_name; end if;
  return new;
end $$;

create trigger trg_guard_supplier_delegated_update before update on public.suppliers
  for each row execute function public.guard_delegated_update('settings');

do $$
declare table_name text;
declare scope_expression text;
begin
  foreach table_name in array array['business_records','purchases','waste_records','fixed_costs','variable_costs','employees','schedules'] loop
    if table_name = 'employees' then
      scope_expression := 'can_access_employee(id, primary_store_id, %L)';
    elsif table_name = 'schedules' then
      scope_expression := 'can_access_schedule(employee_id, store_id, %L)';
    else
      scope_expression := format('can_access_store(store_id, %L, %%L)', table_name);
    end if;
    execute format('drop policy if exists %I on public.%I', table_name || '_update', table_name);
    execute format(
      'create policy %I on public.%I for update to authenticated using ((deleted_at is null or is_super_admin()) and (%s or %s)) with check (%s or %s)',
      table_name || '_update', table_name,
      format(scope_expression, 'update'), format(scope_expression, 'delete'),
      format(scope_expression, 'update'), format(scope_expression, 'delete')
    );
    execute format('create trigger %I before update on public.%I for each row execute function public.guard_delegated_update(%L)',
      'trg_guard_' || table_name || '_delegated_update', table_name, table_name);
  end loop;
end $$;
