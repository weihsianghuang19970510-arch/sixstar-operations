alter table public.business_records
  add column if not exists monthly_customer_amount numeric(14,2) not null default 0,
  add column if not exists pending_settlement_amount numeric(14,2) not null default 0;

alter table public.business_records
  add constraint business_records_monthly_customer_amount_check check (monthly_customer_amount >= 0),
  add constraint business_records_pending_settlement_amount_check check (pending_settlement_amount >= 0);

create or replace function public.save_business_day_v4(
  p_business_date date,
  p_store_id uuid,
  p_cash_amount numeric,
  p_electronic_payment_amount numeric,
  p_delivery_platform_amount numeric,
  p_employee_meal_card_amount numeric,
  p_monthly_customer_amount numeric,
  p_pending_settlement_amount numeric,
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
                     + coalesce(p_delivery_platform_amount, 0) + coalesce(p_employee_meal_card_amount, 0)
                     + coalesce(p_monthly_customer_amount, 0) + coalesce(p_pending_settlement_amount, 0);
begin
  if coalesce(p_monthly_customer_amount, 0) < 0 then
    raise exception '月結客戶金額不可小於 0';
  end if;
  if coalesce(p_pending_settlement_amount, 0) < 0 then
    raise exception '待結款項不可小於 0';
  end if;

  v_result := public.save_business_day_v3(
    p_business_date, p_store_id, p_cash_amount, p_electronic_payment_amount,
    p_delivery_platform_amount, p_employee_meal_card_amount, p_note, p_attendance
  );

  update public.business_records
  set monthly_customer_amount = coalesce(p_monthly_customer_amount, 0),
      pending_settlement_amount = coalesce(p_pending_settlement_amount, 0)
  where id = (v_result ->> 'business_record_id')::uuid;

  if not found then
    raise exception '營業紀錄儲存失敗';
  end if;

  return jsonb_set(v_result, '{revenue}', to_jsonb(v_revenue), true);
end;
$$;

revoke all on function public.save_business_day_v4(date, uuid, numeric, numeric, numeric, numeric, numeric, numeric, text, jsonb) from public, anon;
grant execute on function public.save_business_day_v4(date, uuid, numeric, numeric, numeric, numeric, numeric, numeric, text, jsonb) to authenticated;
