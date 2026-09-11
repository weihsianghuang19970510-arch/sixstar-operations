-- Allow attendance on dates earlier than an employee's first compensation record.
-- Prefer a compensation record valid on the attendance date; otherwise use the
-- nearest configured record so historical business records remain saveable.
do $$
declare
  function_sql text;
  old_filter text := $filter$
      and ech.deleted_at is null
      and new.attendance_date >= ech.effective_from
      and (ech.effective_to is null or new.attendance_date <= ech.effective_to)
    order by ech.effective_from desc
$filter$;
  new_filter text := $filter$
      and ech.deleted_at is null
    order by
      case
        when new.attendance_date >= ech.effective_from
         and (ech.effective_to is null or new.attendance_date <= ech.effective_to)
        then 0 else 1
      end,
      case when ech.effective_from > new.attendance_date then ech.effective_from end asc,
      ech.effective_from desc
$filter$;
begin
  select pg_get_functiondef(p.oid)
    into function_sql
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'prepare_daily_attendance';

  if function_sql is null then
    raise exception 'prepare_daily_attendance() was not found';
  end if;

  if position(new_filter in function_sql) > 0 then
    return;
  end if;

  if position(old_filter in function_sql) = 0 then
    raise exception 'Expected compensation lookup was not found';
  end if;

  execute replace(function_sql, old_filter, new_filter);
end;
$$;
