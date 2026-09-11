-- Six Star Operations: protect the sole super administrator and speed up dashboard date queries.

create or replace function public.enforce_single_super_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old_role text;
  v_new_role text;
begin
  select r.code into v_new_role from public.roles r where r.id = new.role_id;

  if tg_op = 'UPDATE' then
    select r.code into v_old_role from public.roles r where r.id = old.role_id;
    if v_old_role = 'super_admin' and (
      v_new_role is distinct from 'super_admin'
      or new.is_active is distinct from true
      or new.deleted_at is not null
    ) then
      raise exception '唯一超級管理員帳號不可降級、停用或刪除';
    end if;
    if v_old_role is distinct from 'super_admin' and v_new_role = 'super_admin' then
      raise exception '系統只允許一位超級管理員';
    end if;
  elsif v_new_role = 'super_admin' and exists (
    select 1 from public.profiles p
    join public.roles r on r.id = p.role_id
    where r.code = 'super_admin' and p.deleted_at is null
  ) then
    raise exception '系統只允許一位超級管理員';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_single_super_admin() from public, anon, authenticated;

drop trigger if exists profiles_single_super_admin_guard on public.profiles;
create trigger profiles_single_super_admin_guard
before insert or update of role_id, is_active, deleted_at on public.profiles
for each row execute function public.enforce_single_super_admin();

create index if not exists idx_purchases_active_store_date
  on public.purchases(store_id, purchase_date desc) where deleted_at is null;
create index if not exists idx_waste_records_active_store_date
  on public.waste_records(store_id, waste_date desc) where deleted_at is null;
create index if not exists idx_variable_costs_active_store_date
  on public.variable_costs(store_id, cost_date desc) where deleted_at is null;

-- The sole super administrator always receives every current and future permission.
insert into public.role_permissions(role_id, permission_id, allowed, data_scope)
select r.id, p.id, true, 'all'
from public.roles r
cross join public.permissions p
where r.code = 'super_admin' and r.deleted_at is null and p.deleted_at is null
on conflict (role_id, permission_id)
do update set allowed = true, data_scope = 'all';

create or replace function public.grant_new_permission_to_super_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.role_permissions(role_id, permission_id, allowed, data_scope)
  select r.id, new.id, true, 'all'
  from public.roles r
  where r.code = 'super_admin' and r.deleted_at is null
  on conflict (role_id, permission_id)
  do update set allowed = true, data_scope = 'all';
  return new;
end;
$$;

revoke all on function public.grant_new_permission_to_super_admin() from public, anon, authenticated;

drop trigger if exists permissions_auto_grant_super_admin on public.permissions;
create trigger permissions_auto_grant_super_admin
after insert on public.permissions
for each row execute function public.grant_new_permission_to_super_admin();
