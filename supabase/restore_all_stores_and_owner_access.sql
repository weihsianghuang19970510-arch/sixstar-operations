-- Restore the original eight stores while preserving records linked to the existing Daye store.
update public.stores
set code = 'S004', name = '台中大業店', sort_order = 40, is_active = true, deleted_at = null
where id = 'fb62c942-0305-4b81-8f33-bc5c3a355797'::uuid;

insert into public.stores (code, name, is_active, sort_order)
values
  ('S001', '南投集賢店', true, 10),
  ('S002', '南投草屯店', true, 20),
  ('S003', '南投平山團膳', true, 30),
  ('S005', '中科台積電 A', true, 50),
  ('S006', '中科台積電 B', true, 60),
  ('S007', '台中后里美光', true, 70),
  ('S008', '竹科台積一店', true, 80)
on conflict (code) do update
set name = excluded.name,
    is_active = true,
    sort_order = excluded.sort_order,
    deleted_at = null;

-- The sole super administrator owns the system and is never limited by store assignments.
create or replace function public.can_access_store(
  p_store_id uuid,
  p_module_key text,
  p_action_key text
)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_scope text;
begin
  if auth.uid() is null or not public.is_active_user() then
    return false;
  end if;

  if public.is_super_admin() then
    return true;
  end if;

  if not public.has_permission(p_module_key, p_action_key) then
    return false;
  end if;

  v_scope := public.permission_scope(p_module_key, p_action_key);
  if v_scope = 'all' then
    return true;
  end if;
  if v_scope = 'assigned_stores' then
    return exists (
      select 1 from public.profile_store_access psa
      where psa.profile_id = auth.uid() and psa.store_id = p_store_id
    );
  end if;
  if v_scope = 'own_store' then
    return exists (
      select 1 from public.profile_store_access psa
      where psa.profile_id = auth.uid() and psa.store_id = p_store_id and psa.is_primary = true
    );
  end if;
  return false;
end;
$$;

revoke all on function public.can_access_store(uuid, text, text) from public, anon;
grant execute on function public.can_access_store(uuid, text, text) to authenticated;
