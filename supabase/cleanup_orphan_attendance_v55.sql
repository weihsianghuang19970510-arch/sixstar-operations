-- 清除已刪除營業紀錄留下的出勤與人事成本。
update public.daily_attendance attendance
set deleted_at = now(), updated_at = now()
where attendance.deleted_at is null
  and not exists (
    select 1
    from public.business_records business
    where business.business_date = attendance.attendance_date
      and business.store_id = attendance.store_id
      and business.deleted_at is null
  );
