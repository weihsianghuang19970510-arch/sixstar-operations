alter table public.stores add column if not exists store_type text not null default 'retail';
alter table public.stores drop constraint if exists stores_store_type_check;
alter table public.stores add constraint stores_store_type_check check (store_type in ('retail','factory'));

create or replace function public.load_accessible_stores(p_include_inactive boolean default false)
returns jsonb language plpgsql stable security definer
set search_path to 'public','pg_temp' as $$
declare v_result jsonb;
begin
  if auth.uid() is null then raise exception '尚未登入'; end if;
  if not public.is_active_user() then raise exception '帳號已停用'; end if;
  if public.is_super_admin() then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',s.id,'code',s.code,'name',s.name,'is_active',s.is_active,
      'sort_order',s.sort_order,'store_type',s.store_type
    ) order by s.sort_order,s.code),'[]'::jsonb)
    into v_result
    from public.stores s
    where s.deleted_at is null and (p_include_inactive or s.is_active);
  else
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',s.id,'code',s.code,'name',s.name,'is_active',s.is_active,
      'sort_order',s.sort_order,'store_type',s.store_type
    ) order by s.sort_order,s.code),'[]'::jsonb)
    into v_result
    from public.profile_store_access psa join public.stores s on s.id=psa.store_id
    where psa.profile_id=auth.uid() and s.deleted_at is null
      and (p_include_inactive or s.is_active);
  end if;
  return v_result;
end $$;
revoke all on function public.load_accessible_stores(boolean) from public,anon;
grant execute on function public.load_accessible_stores(boolean) to authenticated;

-- Existing named technology-factory locations start in meal-count mode.
update public.stores set store_type='factory'
where code in ('S005','S006','S007','S008')
  and (name like '%台積%' or name like '%美光%')
  and deleted_at is null;
