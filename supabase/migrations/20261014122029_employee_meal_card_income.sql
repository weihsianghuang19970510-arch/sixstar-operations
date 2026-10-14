alter table public.business_records
  add column if not exists employee_meal_card_amount numeric(14,2) not null default 0;

alter table public.business_records
  drop constraint if exists business_records_employee_meal_card_amount_check;

alter table public.business_records
  add constraint business_records_employee_meal_card_amount_check
  check (employee_meal_card_amount >= 0);

create or replace function public.save_business_day_v3(
  p_business_date date,
  p_store_id uuid,
  p_cash_amount numeric,
  p_electronic_payment_amount numeric,
  p_delivery_platform_amount numeric,
  p_employee_meal_card_amount numeric,
  p_note text,
  p_attendance jsonb
) returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_result jsonb;
  v_revenue numeric := coalesce(p_cash_amount, 0) + coalesce(p_electronic_payment_amount, 0)
                     + coalesce(p_delivery_platform_amount, 0) + coalesce(p_employee_meal_card_amount, 0);
begin
  if coalesce(p_employee_meal_card_amount, 0) < 0 then
    raise exception '員工刷餐金額不可小於 0';
  end if;

  v_result := public.save_business_day_v2(
    p_business_date, p_store_id, p_cash_amount, p_electronic_payment_amount,
    p_delivery_platform_amount, p_note, p_attendance
  );

  update public.business_records
  set employee_meal_card_amount = coalesce(p_employee_meal_card_amount, 0)
  where id = (v_result ->> 'business_record_id')::uuid;

  return jsonb_set(v_result, '{revenue}', to_jsonb(v_revenue), true);
end;
$$;

revoke all on function public.save_business_day_v3(date, uuid, numeric, numeric, numeric, numeric, text, jsonb) from public, anon;
grant execute on function public.save_business_day_v3(date, uuid, numeric, numeric, numeric, numeric, text, jsonb) to authenticated;
