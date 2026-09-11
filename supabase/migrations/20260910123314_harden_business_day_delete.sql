create or replace function public.delete_business_day(p_business_record_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_record public.business_records%rowtype;
  v_deleted_at timestamptz := now();
  v_attendance_count integer := 0;
begin
  select * into v_record
  from public.business_records
  where id = p_business_record_id and deleted_at is null
  for update;

  if not found then
    raise exception '找不到這筆營業紀錄，可能已被刪除';
  end if;

  update public.daily_attendance
  set deleted_at = v_deleted_at, updated_at = v_deleted_at
  where attendance_date = v_record.business_date
    and store_id = v_record.store_id
    and deleted_at is null;
  get diagnostics v_attendance_count = row_count;

  update public.business_records
  set deleted_at = v_deleted_at, updated_at = v_deleted_at
  where id = v_record.id;

  return jsonb_build_object(
    'business_record_id', v_record.id,
    'attendance_count', v_attendance_count,
    'deleted_at', v_deleted_at
  );
end;
$$;

-- The application has no anonymous data APIs. Authentication screens use
-- Supabase Auth directly, so custom public RPCs should never be callable by anon.
do $$
declare r record;
begin
  for r in
    select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
  loop
    execute format(
      'revoke execute on function %I.%I(%s) from anon',
      r.nspname, r.proname, r.args
    );
  end loop;
end;
$$;

revoke all on function public.delete_business_day(uuid) from public, anon;
grant execute on function public.delete_business_day(uuid) to authenticated;

alter function public.set_updated_at() set search_path = public, pg_temp;

do $$
declare r record;
begin
  for r in
    select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
  loop
    execute format(
      'revoke execute on function %I.%I(%s) from public, anon',
      r.nspname, r.proname, r.args
    );
  end loop;
end;
$$;
