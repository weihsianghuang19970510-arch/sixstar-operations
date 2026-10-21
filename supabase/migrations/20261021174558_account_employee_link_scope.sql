-- Linking an employee to a login account is an account-management action.
-- Salary, status, store and other employee edits still require employees.update.
create or replace function public.guard_delegated_update()
returns trigger language plpgsql security invoker as $$
declare module_key text := tg_argv[0]; action_key text; allowed boolean;
begin
  if public.is_super_admin() then return new; end if;
  if old.deleted_at is not null and new.deleted_at is null then
    raise exception 'Only a super administrator may restore deleted records';
  end if;
  action_key := case when old.deleted_at is null and new.deleted_at is not null then 'delete' else 'update' end;
  if tg_table_name = 'suppliers' then
    allowed := public.has_permission('settings',action_key);
  elsif tg_table_name = 'employees' then
    if action_key='update' and old.profile_id is distinct from new.profile_id
      and (to_jsonb(old) - 'profile_id' - 'updated_at') = (to_jsonb(new) - 'profile_id' - 'updated_at') then
      allowed := public.can_access_store(old.primary_store_id,'permissions_admin','update')
        and public.can_access_store(new.primary_store_id,'permissions_admin','update');
    else
      allowed := public.can_access_employee(old.id,old.primary_store_id,action_key)
        and public.can_access_employee(new.id,new.primary_store_id,action_key);
    end if;
  elsif tg_table_name = 'schedules' then
    allowed := public.can_access_schedule(old.employee_id,old.store_id,action_key)
      and public.can_access_schedule(new.employee_id,new.store_id,action_key);
  else
    allowed := public.can_access_store(old.store_id,module_key,action_key)
      and public.can_access_store(new.store_id,module_key,action_key);
  end if;
  if not coalesce(allowed,false) then raise exception 'Permission denied for % on %',action_key,tg_table_name; end if;
  return new;
end $$;

drop policy if exists employees_account_link_update on public.employees;
create policy employees_account_link_update on public.employees for update to authenticated
  using (can_access_store(primary_store_id,'permissions_admin','update'))
  with check (can_access_store(primary_store_id,'permissions_admin','update'));
