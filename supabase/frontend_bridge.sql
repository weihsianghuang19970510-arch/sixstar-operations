-- 六星便當 v5.2 前端橋接函式
-- 目的：讓新版 RLS 架構下的登入角色與可用門市可以安全由前端讀取。
-- 此檔不新增資料表，也不改動既有交易資料。

create or replace function public.get_my_app_context()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_result jsonb;
begin
  if auth.uid() is null then
    return null;
  end if;

  select jsonb_build_object(
    'id', p.id,
    'full_name', p.full_name,
    'role', r.code,
    'role_name', r.name,
    'is_active', p.is_active and r.is_active
  )
  into v_result
  from public.profiles p
  join public.roles r on r.id = p.role_id
  where p.id = auth.uid()
    and p.deleted_at is null
    and r.deleted_at is null
  limit 1;

  return v_result;
end;
$$;

revoke all on function public.get_my_app_context() from public;
grant execute on function public.get_my_app_context() to authenticated;


create or replace function public.load_accessible_stores(
  p_include_inactive boolean default false
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception '尚未登入';
  end if;

  if not public.is_active_user() then
    raise exception '帳號已停用';
  end if;

  if public.is_super_admin() then
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', s.id,
          'code', s.code,
          'name', s.name,
          'is_active', s.is_active,
          'sort_order', s.sort_order
        )
        order by s.sort_order, s.code
      ),
      '[]'::jsonb
    )
    into v_result
    from public.stores s
    where s.deleted_at is null
      and (p_include_inactive or s.is_active = true);

    return v_result;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', s.id,
        'code', s.code,
        'name', s.name,
        'is_active', s.is_active,
        'sort_order', s.sort_order
      )
      order by s.sort_order, s.code
    ),
    '[]'::jsonb
  )
  into v_result
  from public.profile_store_access psa
  join public.stores s on s.id = psa.store_id
  where psa.profile_id = auth.uid()
    and s.deleted_at is null
    and (p_include_inactive or s.is_active = true);

  return v_result;
end;
$$;

revoke all on function public.load_accessible_stores(boolean) from public;
grant execute on function public.load_accessible_stores(boolean) to authenticated;
