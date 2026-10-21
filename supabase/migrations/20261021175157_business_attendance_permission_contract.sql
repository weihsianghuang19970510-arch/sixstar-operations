-- The business-day RPC performs several UPDATEs immediately after INSERT.
-- A create-only user may finish that same transaction, but cannot edit later.
create policy business_records_same_transaction_update on public.business_records
for update to authenticated
using (created_by=auth.uid() and created_at=transaction_timestamp()
  and can_access_store(store_id,'business_records','create'))
with check (created_by=auth.uid() and created_at=transaction_timestamp()
  and can_access_store(store_id,'business_records','create'));

drop policy if exists daily_attendance_update on public.daily_attendance;
create policy daily_attendance_update on public.daily_attendance for update to authenticated
using ((deleted_at is null or is_super_admin()) and
  (can_access_attendance(employee_id,store_id,'update') or can_access_attendance(employee_id,store_id,'delete')))
with check (can_access_attendance(employee_id,store_id,'update') or can_access_attendance(employee_id,store_id,'delete'));

create or replace function public.guard_delegated_update()
returns trigger language plpgsql security invoker as $$
declare module_key text := tg_argv[0]; action_key text; allowed boolean;
begin
  if public.is_super_admin() then return new; end if;
  if old.deleted_at is not null and new.deleted_at is null then
    raise exception 'Only a super administrator may restore deleted records';
  end if;
  action_key := case when old.deleted_at is null and new.deleted_at is not null then 'delete' else 'update' end;
  if tg_table_name='suppliers' then
    allowed := public.has_permission('settings',action_key);
  elsif tg_table_name='employees' then
    if action_key='update' and old.profile_id is distinct from new.profile_id
      and (to_jsonb(old)-'profile_id'-'updated_at')=(to_jsonb(new)-'profile_id'-'updated_at') then
      allowed := public.can_access_store(old.primary_store_id,'permissions_admin','update')
        and public.can_access_store(new.primary_store_id,'permissions_admin','update');
    else
      allowed := public.can_access_employee(old.id,old.primary_store_id,action_key)
        and public.can_access_employee(new.id,new.primary_store_id,action_key);
    end if;
  elsif tg_table_name='schedules' then
    allowed := public.can_access_schedule(old.employee_id,old.store_id,action_key)
      and public.can_access_schedule(new.employee_id,new.store_id,action_key);
  elsif tg_table_name='daily_attendance' then
    allowed := public.can_access_attendance(old.employee_id,old.store_id,action_key)
      and public.can_access_attendance(new.employee_id,new.store_id,action_key);
    if action_key='delete' and not allowed then
      allowed := public.can_access_store(old.store_id,'business_records','delete') and exists (
        select 1 from public.business_records br where br.business_date=old.attendance_date
          and br.store_id=old.store_id and br.deleted_at is not null
      );
    end if;
  elsif tg_table_name='business_records' and action_key='update'
    and old.created_by=auth.uid() and old.created_at=transaction_timestamp() then
    allowed := public.can_access_store(old.store_id,'business_records','create')
      and public.can_access_store(new.store_id,'business_records','create');
  else
    allowed := public.can_access_store(old.store_id,module_key,action_key)
      and public.can_access_store(new.store_id,module_key,action_key);
  end if;
  if not coalesce(allowed,false) then raise exception 'Permission denied for % on %',action_key,tg_table_name; end if;
  return new;
end $$;
create trigger trg_guard_daily_attendance_delegated_update before update on public.daily_attendance
for each row execute function public.guard_delegated_update('attendance');

create or replace function public.guard_daily_attendance_soft_delete()
returns trigger language plpgsql security definer set search_path to 'public','pg_temp' as $$
begin
  if old.deleted_at is null and new.deleted_at is not null and not (
    public.can_access_attendance(old.employee_id,old.store_id,'delete')
    or (public.can_access_store(old.store_id,'business_records','delete') and exists (
      select 1 from public.business_records br where br.business_date=old.attendance_date
        and br.store_id=old.store_id and br.deleted_at is not null
    ))
  ) then raise exception '你沒有刪除此出勤紀錄的權限'; end if;
  if old.deleted_at is not null and new.deleted_at is null and not public.is_super_admin() then
    raise exception '只有超級管理員可以恢復已刪除的出勤紀錄';
  end if;
  return new;
end $$;

create or replace function public.delete_business_day(p_business_record_id uuid)
returns jsonb language plpgsql security definer set search_path to 'public','auth','pg_temp' as $$
declare v_record public.business_records%rowtype; v_deleted_at timestamptz := now(); v_attendance_count integer := 0;
begin
  select * into v_record from public.business_records
  where id=p_business_record_id and deleted_at is null for update;
  if not found then raise exception '找不到這筆營業紀錄，可能已被刪除'; end if;
  if not public.can_access_store(v_record.store_id,'business_records','delete') then
    raise exception '你沒有刪除此門市營業紀錄的權限';
  end if;
  update public.business_records set deleted_at=v_deleted_at,updated_at=v_deleted_at where id=v_record.id;
  update public.daily_attendance set deleted_at=v_deleted_at,updated_at=v_deleted_at
    where attendance_date=v_record.business_date and store_id=v_record.store_id and deleted_at is null;
  get diagnostics v_attendance_count=row_count;
  if exists(select 1 from public.daily_attendance where attendance_date=v_record.business_date
    and store_id=v_record.store_id and deleted_at is null) then raise exception '出勤資料未完全移除，營業紀錄刪除已回滾'; end if;
  return jsonb_build_object('business_record_id',v_record.id,'attendance_count',v_attendance_count,'deleted_at',v_deleted_at);
end $$;
grant execute on function public.delete_business_day(uuid) to authenticated;
