alter table public.business_records add column if not exists revenue_mode text;
alter table public.business_records drop constraint if exists business_records_revenue_mode_check;
alter table public.business_records add constraint business_records_revenue_mode_check check (revenue_mode in ('retail','factory'));

create or replace function public.save_business_day_v6(
  p_business_date date,p_store_id uuid,p_cash_amount numeric,
  p_electronic_payment_amount numeric,p_delivery_platform_amount numeric,
  p_employee_meal_card_amount numeric,p_monthly_customer_amount numeric,
  p_pending_settlement_amount numeric,p_note text,p_attendance jsonb,
  p_products jsonb,p_menus jsonb
) returns jsonb language plpgsql security invoker set search_path to 'public','pg_temp' as $$
declare v_result jsonb; v_mode text;
begin
  select s.store_type into v_mode from public.stores s where s.id=p_store_id and s.deleted_at is null;
  if v_mode is null then raise exception '門市不存在'; end if;
  if jsonb_typeof(coalesce(p_menus,'[]'::jsonb)) <> 'array'
     or jsonb_array_length(coalesce(p_menus,'[]'::jsonb)) = 0 then
    raise exception '請至少填寫一項菜單餐數';
  end if;
  if v_mode='retail' and coalesce(p_cash_amount,0)+coalesce(p_electronic_payment_amount,0)
    +coalesce(p_delivery_platform_amount,0)+coalesce(p_employee_meal_card_amount,0)
    +coalesce(p_monthly_customer_amount,0)+coalesce(p_pending_settlement_amount,0) <= 0 then
    raise exception '一般門市請填寫實際金額';
  end if;
  v_result := public.save_business_day_v5(p_business_date,p_store_id,p_cash_amount,
    p_electronic_payment_amount,p_delivery_platform_amount,p_employee_meal_card_amount,
    p_monthly_customer_amount,p_pending_settlement_amount,p_note,p_attendance,p_products);
  perform public.save_menu_sales_for_business_day((v_result->>'business_record_id')::uuid,p_menus);
  update public.business_records set revenue_mode=v_mode where id=(v_result->>'business_record_id')::uuid;
  if not found then raise exception '營業紀錄儲存失敗'; end if;
  return v_result;
end $$;
revoke all on function public.save_business_day_v6(date,uuid,numeric,numeric,numeric,numeric,numeric,numeric,text,jsonb,jsonb,jsonb) from public,anon;
grant execute on function public.save_business_day_v6(date,uuid,numeric,numeric,numeric,numeric,numeric,numeric,text,jsonb,jsonb,jsonb) to authenticated;
