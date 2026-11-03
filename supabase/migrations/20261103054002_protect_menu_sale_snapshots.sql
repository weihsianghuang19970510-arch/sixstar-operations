-- Only the checked RPC may write menu sale and ingredient snapshots.
revoke insert,delete on public.business_menu_sales,public.business_menu_sale_ingredients from authenticated;

create function public.save_menu_sales_for_business_day(p_business_record_id uuid,p_menus jsonb)
returns void language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare v_record public.business_records%rowtype; v_item jsonb; v_menu record; v_sale_id uuid;
  v_quantity integer; v_existing integer;
begin
  if auth.uid() is null then raise exception '尚未登入'; end if;
  select * into v_record from public.business_records where id=p_business_record_id and deleted_at is null for update;
  if not found then raise exception '營業紀錄不存在'; end if;
  if not (public.can_access_store(v_record.store_id,'business_records','update') or
    (v_record.created_by=auth.uid() and v_record.created_at=transaction_timestamp()
      and public.can_access_store(v_record.store_id,'business_records','create'))) then
    raise exception '沒有修改此門市菜單銷售的權限'; end if;
  if jsonb_typeof(coalesce(p_menus,'[]'::jsonb)) <> 'array' then raise exception '菜單餐數格式錯誤'; end if;
  if (select count(*) from jsonb_array_elements(coalesce(p_menus,'[]'::jsonb))) <>
     (select count(distinct j->>'menu_item_id') from jsonb_array_elements(coalesce(p_menus,'[]'::jsonb)) j) then
    raise exception '菜單品項不可重複'; end if;
  delete from public.business_menu_sales s where s.business_record_id=v_record.id and not exists (
    select 1 from jsonb_array_elements(coalesce(p_menus,'[]'::jsonb)) j
    where (j->>'menu_item_id')::uuid=s.menu_item_id);
  for v_item in select value from jsonb_array_elements(coalesce(p_menus,'[]'::jsonb)) loop
    if coalesce(v_item->>'quantity','') !~ '^[1-9][0-9]*$' then raise exception '菜單餐數須為正整數'; end if;
    v_quantity := (v_item->>'quantity')::integer;
    select s.quantity into v_existing from public.business_menu_sales s
      where s.business_record_id=v_record.id and s.menu_item_id=(v_item->>'menu_item_id')::uuid;
    if found and v_existing=v_quantity then continue; end if;
    delete from public.business_menu_sales s where s.business_record_id=v_record.id
      and s.menu_item_id=(v_item->>'menu_item_id')::uuid;
    select m.id,m.code,m.name,sp.price into v_menu
    from public.menu_items m join public.menu_store_prices sp on sp.menu_item_id=m.id
    where m.id=(v_item->>'menu_item_id')::uuid and m.deleted_at is null and m.is_active
      and sp.store_id=v_record.store_id and sp.is_active;
    if not found then raise exception '菜單未於此門市啟用'; end if;
    if not exists(select 1 from public.menu_recipes where menu_item_id=v_menu.id) then raise exception '菜單尚未設定原料'; end if;
    insert into public.business_menu_sales(business_record_id,store_id,business_date,menu_item_id,
      menu_code_snapshot,menu_name_snapshot,quantity,unit_price_snapshot,unit_food_cost_snapshot)
    select v_record.id,v_record.store_id,v_record.business_date,v_menu.id,v_menu.code,v_menu.name,v_quantity,v_menu.price,
      coalesce(sum(r.quantity_base*p.reference_cost),0)
    from public.menu_recipes r join public.products p on p.id=r.product_id where r.menu_item_id=v_menu.id
    returning id into v_sale_id;
    insert into public.business_menu_sale_ingredients(sale_id,product_id,product_name_snapshot,
      unit_name_snapshot,quantity_base_per_meal_snapshot,reference_cost_snapshot)
    select v_sale_id,p.id,p.name,coalesce(u.name,'單位'),r.quantity_base,p.reference_cost
    from public.menu_recipes r join public.products p on p.id=r.product_id
    left join public.units u on u.id=p.base_unit_id where r.menu_item_id=v_menu.id;
  end loop;
end $$;

create or replace function public.save_business_day_v6(
  p_business_date date, p_store_id uuid, p_cash_amount numeric,
  p_electronic_payment_amount numeric, p_delivery_platform_amount numeric,
  p_employee_meal_card_amount numeric, p_monthly_customer_amount numeric,
  p_pending_settlement_amount numeric, p_note text, p_attendance jsonb,
  p_products jsonb, p_menus jsonb
) returns jsonb language plpgsql security invoker set search_path to 'public','pg_temp' as $$
declare v_result jsonb;
begin
  v_result := public.save_business_day_v5(p_business_date,p_store_id,p_cash_amount,
    p_electronic_payment_amount,p_delivery_platform_amount,p_employee_meal_card_amount,
    p_monthly_customer_amount,p_pending_settlement_amount,p_note,p_attendance,p_products);
  perform public.save_menu_sales_for_business_day((v_result->>'business_record_id')::uuid,p_menus);
  return v_result;
end $$;
revoke all on function public.save_menu_sales_for_business_day(uuid,jsonb) from public,anon;
grant execute on function public.save_menu_sales_for_business_day(uuid,jsonb) to authenticated;
