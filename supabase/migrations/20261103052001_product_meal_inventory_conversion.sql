-- Meal counts and stock units are different measures. Keep the conversion used by each saved day.
alter table public.products add column stock_deduction_per_meal numeric(14,3)
  check (stock_deduction_per_meal >= 0);
alter table public.business_product_quantities add column stock_deduction_per_meal_snapshot numeric(14,3)
  check (stock_deduction_per_meal_snapshot >= 0);

create or replace function public.save_business_day_v5(
  p_business_date date, p_store_id uuid, p_cash_amount numeric,
  p_electronic_payment_amount numeric, p_delivery_platform_amount numeric,
  p_employee_meal_card_amount numeric, p_monthly_customer_amount numeric,
  p_pending_settlement_amount numeric, p_note text, p_attendance jsonb,
  p_products jsonb
) returns jsonb language plpgsql set search_path to 'public','pg_temp' as $$
declare v_result jsonb; v_id uuid; v_item jsonb; v_product_id uuid; v_quantity numeric;
begin
  if jsonb_typeof(coalesce(p_products, '[]'::jsonb)) <> 'array' then
    raise exception '品項數量格式錯誤';
  end if;
  if exists (
    select 1 from jsonb_array_elements(coalesce(p_products, '[]'::jsonb)) j
    where nullif(j->>'product_id','') is null or
      (j->>'quantity') is null or
      (j->>'quantity') !~ '^[0-9]+(\.[0-9]{1,3})?$'
  ) then raise exception '品項數量須為非負數，最多三位小數'; end if;
  if (select count(*) from jsonb_array_elements(coalesce(p_products, '[]'::jsonb))) <>
     (select count(distinct j->>'product_id') from jsonb_array_elements(coalesce(p_products, '[]'::jsonb)) j) then
    raise exception '品項不可重複';
  end if;
  v_result := public.save_business_day_v4(p_business_date,p_store_id,p_cash_amount,
    p_electronic_payment_amount,p_delivery_platform_amount,p_employee_meal_card_amount,
    p_monthly_customer_amount,p_pending_settlement_amount,p_note,p_attendance);
  v_id := (v_result->>'business_record_id')::uuid;
  delete from public.business_product_quantities where business_record_id = v_id;
  for v_item in select value from jsonb_array_elements(coalesce(p_products,'[]'::jsonb)) loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_quantity := (v_item->>'quantity')::numeric;
    if not exists (select 1 from public.products where id=v_product_id and deleted_at is null) then
      raise exception '品項不存在或已刪除';
    end if;
    if v_quantity > 0 then
      insert into public.business_product_quantities
        (business_record_id,store_id,business_date,product_id,product_code_snapshot,
         product_name_snapshot,unit_name_snapshot,quantity,stock_deduction_per_meal_snapshot)
      select v_id,p_store_id,p_business_date,p.id,p.code,p.name,coalesce(u.name,'單位'),
        v_quantity,p.stock_deduction_per_meal
      from public.products p left join public.units u on u.id=p.base_unit_id
      where p.id=v_product_id;
    end if;
  end loop;
  return v_result;
end $$;

create or replace function public.get_inventory_snapshot(p_store_id uuid, p_as_of date)
returns table (product_id uuid, code text, name text, unit text, counted_at date,
  counted_quantity numeric, purchased_since numeric, wasted_since numeric,
  sold_since numeric, estimated_quantity numeric)
language plpgsql security definer set search_path to 'public','pg_temp' as $$
begin
  if auth.uid() is null or not public.can_access_store(p_store_id,'purchases','view') then
    raise exception '沒有查看此門市庫存的權限';
  end if;
  if p_as_of is null then raise exception '請選擇日期'; end if;
  return query
  select p.id,p.code,p.name,coalesce(u.name,'單位'),c.count_date,c.quantity,
    coalesce(pr.qty,0),coalesce(wa.qty,0),coalesce(sa.qty,0),
    case when c.count_date is null then null
      else c.quantity+coalesce(pr.qty,0)-coalesce(wa.qty,0)-coalesce(sa.qty,0) end
  from public.products p
  left join public.units u on u.id=p.base_unit_id
  left join lateral (
    select ic.count_date,ic.quantity from public.inventory_counts ic
    where ic.store_id=p_store_id and ic.product_id=p.id and ic.count_date<=p_as_of
    order by ic.count_date desc limit 1
  ) c on true
  left join lateral (
    select sum(x.base_quantity_snapshot) qty from public.purchases x
    where x.store_id=p_store_id and x.product_id=p.id and x.deleted_at is null
      and x.purchase_date>coalesce(c.count_date,p_as_of) and x.purchase_date<=p_as_of
  ) pr on true
  left join lateral (
    select sum(x.base_quantity_snapshot) qty from public.waste_records x
    where x.store_id=p_store_id and x.product_id=p.id and x.deleted_at is null
      and x.waste_date>coalesce(c.count_date,p_as_of) and x.waste_date<=p_as_of
  ) wa on true
  left join lateral (
    select sum(x.quantity * coalesce(x.stock_deduction_per_meal_snapshot,0)) qty
    from public.business_product_quantities x
    join public.business_records br on br.id=x.business_record_id and br.deleted_at is null
    where x.store_id=p_store_id and x.product_id=p.id
      and x.business_date>coalesce(c.count_date,p_as_of) and x.business_date<=p_as_of
  ) sa on true
  where p.deleted_at is null and p.is_active;
end $$;

revoke all on function public.save_business_day_v5(date,uuid,numeric,numeric,numeric,numeric,numeric,numeric,text,jsonb,jsonb) from public, anon;
grant execute on function public.save_business_day_v5(date,uuid,numeric,numeric,numeric,numeric,numeric,numeric,text,jsonb,jsonb) to authenticated;
revoke all on function public.get_inventory_snapshot(uuid,date) from public, anon;
grant execute on function public.get_inventory_snapshot(uuid,date) to authenticated;
