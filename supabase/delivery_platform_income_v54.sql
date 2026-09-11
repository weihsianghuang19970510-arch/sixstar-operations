alter table public.business_records
  add column if not exists delivery_platform_amount numeric(14,2) not null default 0;

alter table public.business_records
  drop constraint if exists business_payment_match;

alter table public.business_records
  add constraint business_payment_match
  check (abs((cash_amount + electronic_payment_amount) - revenue) < 0.01);

create or replace function public.save_business_day_v2(
  p_business_date date,
  p_store_id uuid,
  p_cash_amount numeric,
  p_electronic_payment_amount numeric,
  p_delivery_platform_amount numeric,
  p_note text,
  p_attendance jsonb
) returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_result jsonb;
  v_revenue numeric := coalesce(p_cash_amount, 0) + coalesce(p_electronic_payment_amount, 0) + coalesce(p_delivery_platform_amount, 0);
begin
  if coalesce(p_delivery_platform_amount, 0) < 0 then
    raise exception '外送平台金額不可小於 0';
  end if;

  v_result := public.save_business_day(
    p_business_date,
    p_store_id,
    coalesce(p_cash_amount, 0),
    coalesce(p_electronic_payment_amount, 0),
    p_note,
    p_attendance
  );

  update public.business_records
  set delivery_platform_amount = coalesce(p_delivery_platform_amount, 0)
  where id = (v_result ->> 'business_record_id')::uuid;

  return jsonb_set(v_result, '{revenue}', to_jsonb(v_revenue), true);
end;
$$;

grant execute on function public.save_business_day_v2(date, uuid, numeric, numeric, numeric, text, jsonb) to authenticated;
