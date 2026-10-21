-- Account administration is delegated by the permissions_admin module.
-- A delegated user may act only on accounts assigned to stores in their scope.
create or replace function public.admin_list_accounts()
returns jsonb language plpgsql stable security definer set search_path to 'public','auth','pg_temp' as $$
declare v_result jsonb;
begin
  if auth.uid() is null or not (public.is_super_admin() or public.has_permission('permissions_admin','view')) then
    raise exception '沒有查看帳號的權限';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',u.id,'email',u.email,'role',r.code,
    'active',coalesce(p.is_active,false) and p.deleted_at is null,
    'employee_id',e.id,
    'store_ids',coalesce((select jsonb_agg(psa.store_id order by psa.is_primary desc,psa.created_at)
      from public.profile_store_access psa where psa.profile_id=u.id),'[]'::jsonb)
    ) order by u.email),'[]'::jsonb)
  into v_result
  from auth.users u
  left join public.profiles p on p.id=u.id
  left join public.roles r on r.id=p.role_id
  left join public.employees e on e.profile_id=u.id and e.deleted_at is null
  where r.code <> 'super_admin'
    and (public.is_super_admin() or (
      exists (select 1 from public.profile_store_access psa where psa.profile_id=u.id
        and public.can_access_store(psa.store_id,'permissions_admin','view'))
      and not exists (select 1 from public.profile_store_access psa where psa.profile_id=u.id
        and not public.can_access_store(psa.store_id,'permissions_admin','view'))
    ));
  return v_result;
end $$;

create or replace function public.admin_save_account(
  p_user_id uuid,p_role_code text,p_active boolean,
  p_employee_id uuid default null,p_store_ids jsonb default '[]'::jsonb
) returns void language plpgsql security definer set search_path to '' as $$
declare v_role_id uuid; v_store_id uuid; v_first boolean := true; v_target_role text;
begin
  if auth.uid() is null or not (public.is_super_admin() or public.has_permission('permissions_admin','update')) then
    raise exception '沒有修改帳號的權限';
  end if;
  select r.code into v_target_role from public.profiles p join public.roles r on r.id=p.role_id where p.id=p_user_id;
  if v_target_role is null then raise exception '找不到帳號'; end if;
  if p_user_id=auth.uid() or v_target_role='super_admin' or p_role_code='super_admin' then
    raise exception '不能變更自己或超級管理員帳號';
  end if;
  if not public.is_super_admin() and not exists (
    select 1 from public.profile_store_access psa where psa.profile_id=p_user_id
      and public.can_access_store(psa.store_id,'permissions_admin','update')
  ) then raise exception '此帳號不在可管理門市內'; end if;
  if not public.is_super_admin() and exists (
    select 1 from public.profile_store_access psa where psa.profile_id=p_user_id
      and not public.can_access_store(psa.store_id,'permissions_admin','update')
  ) then raise exception '此帳號含有權限範圍外的門市'; end if;
  if jsonb_typeof(p_store_ids) <> 'array' then raise exception '門市格式錯誤'; end if;
  if not public.is_super_admin() and jsonb_array_length(p_store_ids)=0 then raise exception '請至少指定一間授權門市'; end if;
  for v_store_id in select value::text::uuid from jsonb_array_elements_text(p_store_ids) loop
    if not public.can_access_store(v_store_id,'permissions_admin','update') then raise exception '不能指定權限範圍外的門市'; end if;
  end loop;
  if p_employee_id is not null and not public.is_super_admin() and not exists (
    select 1 from public.employees e where e.id=p_employee_id and e.deleted_at is null
      and public.can_access_store(e.primary_store_id,'permissions_admin','update')
  ) then raise exception '不能綁定權限範圍外的員工'; end if;
  select r.id into v_role_id from public.roles r where r.code=p_role_code and r.code<>'super_admin'
    and r.deleted_at is null and r.is_active=true limit 1;
  if v_role_id is null then raise exception '無效角色'; end if;
  update public.profiles set role_id=v_role_id,is_active=coalesce(p_active,true),deleted_at=null where id=p_user_id;
  update public.employees set profile_id=null where profile_id=p_user_id and (p_employee_id is null or id<>p_employee_id);
  if p_employee_id is not null then update public.employees set profile_id=p_user_id where id=p_employee_id and deleted_at is null; end if;
  delete from public.profile_store_access where profile_id=p_user_id;
  for v_store_id in select value::text::uuid from jsonb_array_elements_text(p_store_ids) loop
    insert into public.profile_store_access(profile_id,store_id,is_primary) values(p_user_id,v_store_id,v_first)
      on conflict(profile_id,store_id) do update set is_primary=excluded.is_primary;
    v_first:=false;
  end loop;
end $$;

create or replace function public.admin_delete_account(p_user_id uuid)
returns void language plpgsql security definer set search_path to '' as $$
declare v_target_role text;
begin
  if auth.uid() is null or not (public.is_super_admin() or public.has_permission('permissions_admin','delete')) then
    raise exception '沒有刪除帳號的權限';
  end if;
  select r.code into v_target_role from public.profiles p join public.roles r on r.id=p.role_id where p.id=p_user_id;
  if v_target_role is null then raise exception '找不到帳號'; end if;
  if p_user_id=auth.uid() or v_target_role='super_admin' then raise exception '不能刪除自己或超級管理員帳號'; end if;
  if not public.is_super_admin() and not exists (
    select 1 from public.profile_store_access psa where psa.profile_id=p_user_id
      and public.can_access_store(psa.store_id,'permissions_admin','delete')
  ) then raise exception '此帳號不在可管理門市內'; end if;
  if not public.is_super_admin() and exists (
    select 1 from public.profile_store_access psa where psa.profile_id=p_user_id
      and not public.can_access_store(psa.store_id,'permissions_admin','delete')
  ) then raise exception '此帳號含有權限範圍外的門市'; end if;
  delete from auth.users where id=p_user_id;
end $$;

grant execute on function public.admin_list_accounts() to authenticated;
grant execute on function public.admin_save_account(uuid,text,boolean,uuid,jsonb) to authenticated;
grant execute on function public.admin_delete_account(uuid) to authenticated;
