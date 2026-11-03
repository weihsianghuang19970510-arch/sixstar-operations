create table public.menu_items (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  is_active boolean not null default true,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.menu_recipes (
  menu_item_id uuid not null references public.menu_items(id) on delete cascade,
  product_id uuid not null references public.products(id),
  quantity_base numeric(14,4) not null check (quantity_base > 0),
  primary key (menu_item_id,product_id)
);
create table public.menu_store_prices (
  menu_item_id uuid not null references public.menu_items(id) on delete cascade,
  store_id uuid not null references public.stores(id),
  price numeric(14,2) not null check (price >= 0),
  is_active boolean not null default true,
  primary key (menu_item_id,store_id)
);
create table public.business_menu_sales (
  id uuid primary key default gen_random_uuid(),
  business_record_id uuid not null references public.business_records(id),
  store_id uuid not null references public.stores(id),
  business_date date not null,
  menu_item_id uuid not null references public.menu_items(id),
  menu_code_snapshot text not null,
  menu_name_snapshot text not null,
  quantity integer not null check (quantity > 0),
  unit_price_snapshot numeric(14,2) not null,
  unit_food_cost_snapshot numeric(14,4) not null,
  created_at timestamptz not null default now(),
  unique (business_record_id,menu_item_id)
);
create table public.business_menu_sale_ingredients (
  sale_id uuid not null references public.business_menu_sales(id) on delete cascade,
  product_id uuid not null references public.products(id),
  product_name_snapshot text not null,
  unit_name_snapshot text not null,
  quantity_base_per_meal_snapshot numeric(14,4) not null,
  reference_cost_snapshot numeric(14,4) not null,
  primary key (sale_id,product_id)
);
create index business_menu_sales_store_date_idx on public.business_menu_sales(store_id,business_date);
create index business_menu_sale_ingredients_product_idx on public.business_menu_sale_ingredients(product_id);

alter table public.menu_items enable row level security;
alter table public.menu_recipes enable row level security;
alter table public.menu_store_prices enable row level security;
alter table public.business_menu_sales enable row level security;
alter table public.business_menu_sale_ingredients enable row level security;
grant select on public.menu_items,public.menu_recipes,public.menu_store_prices,
  public.business_menu_sales,public.business_menu_sale_ingredients to authenticated;
grant insert,delete on public.business_menu_sales,public.business_menu_sale_ingredients to authenticated;
grant select,insert,update,delete on public.menu_items,public.menu_recipes,public.menu_store_prices,
  public.business_menu_sales,public.business_menu_sale_ingredients to service_role;
create policy menu_items_read on public.menu_items for select to authenticated
  using (public.has_permission('settings','view') or public.has_permission('business_records','view'));
create policy menu_recipes_read on public.menu_recipes for select to authenticated
  using (public.has_permission('settings','view') or public.has_permission('business_records','view'));
create policy menu_store_prices_read on public.menu_store_prices for select to authenticated
  using (public.has_permission('settings','view') or public.can_access_store(store_id,'business_records','view'));
create policy business_menu_sales_read on public.business_menu_sales for select to authenticated
  using (public.can_access_store(store_id,'business_records','view'));
create policy business_menu_sale_ingredients_read on public.business_menu_sale_ingredients for select to authenticated
  using (exists (select 1 from public.business_menu_sales s where s.id=sale_id
    and public.can_access_store(s.store_id,'business_records','view')));
create policy business_menu_sales_insert on public.business_menu_sales for insert to authenticated
  with check (exists(select 1 from public.business_records br where br.id=business_record_id
    and br.store_id=store_id and br.business_date=business_date and br.deleted_at is null
    and (public.can_access_store(store_id,'business_records','update') or
      (br.created_by=auth.uid() and br.created_at=transaction_timestamp()
       and public.can_access_store(store_id,'business_records','create')))));
create policy business_menu_sales_delete on public.business_menu_sales for delete to authenticated
  using (exists(select 1 from public.business_records br where br.id=business_record_id
    and br.store_id=store_id and br.deleted_at is null
    and (public.can_access_store(store_id,'business_records','update') or
      (br.created_by=auth.uid() and br.created_at=transaction_timestamp()
       and public.can_access_store(store_id,'business_records','create')))));
create policy business_menu_sale_ingredients_insert on public.business_menu_sale_ingredients for insert to authenticated
  with check (exists(select 1 from public.business_menu_sales s join public.business_records br on br.id=s.business_record_id
    where s.id=sale_id and br.deleted_at is null and
    (public.can_access_store(s.store_id,'business_records','update') or
      (br.created_by=auth.uid() and br.created_at=transaction_timestamp()
       and public.can_access_store(s.store_id,'business_records','create')))));

create function public.save_menu_item(p_item jsonb) returns uuid
language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare v_id uuid; v_code text; v_name text; v_recipe jsonb; v_price jsonb;
begin
  if auth.uid() is null then raise exception '尚未登入'; end if;
  v_id := nullif(p_item->>'id','')::uuid;
  if v_id is null then
    if not public.has_permission('settings','create') then raise exception '沒有新增菜單權限'; end if;
  elsif not public.has_permission('settings','update') then raise exception '沒有修改菜單權限'; end if;
  v_code := btrim(p_item->>'code'); v_name := btrim(p_item->>'name');
  if coalesce(v_code,'')='' or coalesce(v_name,'')='' then raise exception '菜單代碼與名稱不可空白'; end if;
  if jsonb_typeof(p_item->'recipes') <> 'array' or jsonb_array_length(p_item->'recipes')=0 then
    raise exception '請至少綁定一個原料品項'; end if;
  if jsonb_typeof(p_item->'stores') <> 'array' then raise exception '門市售價格式錯誤'; end if;
  if v_id is null then
    insert into public.menu_items(code,name,is_active) values(v_code,v_name,coalesce((p_item->>'active')::boolean,true)) returning id into v_id;
  else
    update public.menu_items set code=v_code,name=v_name,is_active=coalesce((p_item->>'active')::boolean,true),updated_at=now()
    where id=v_id and deleted_at is null;
    if not found then raise exception '找不到菜單品項'; end if;
    delete from public.menu_recipes where menu_item_id=v_id;
    delete from public.menu_store_prices where menu_item_id=v_id;
  end if;
  for v_recipe in select value from jsonb_array_elements(p_item->'recipes') loop
    if coalesce(v_recipe->>'quantity_base','') !~ '^[0-9]+(\.[0-9]{1,4})?$' or (v_recipe->>'quantity_base')::numeric<=0 then
      raise exception '原料用量須大於 0，最多四位小數'; end if;
    if not exists(select 1 from public.products where id=(v_recipe->>'product_id')::uuid and deleted_at is null and is_active) then
      raise exception '原料品項不存在或已停用'; end if;
    insert into public.menu_recipes(menu_item_id,product_id,quantity_base)
      values(v_id,(v_recipe->>'product_id')::uuid,(v_recipe->>'quantity_base')::numeric);
  end loop;
  for v_price in select value from jsonb_array_elements(p_item->'stores') loop
    if coalesce(v_price->>'price','') !~ '^[0-9]+(\.[0-9]{1,2})?$' then raise exception '售價須為非負數，最多兩位小數'; end if;
    if not exists(select 1 from public.stores where id=(v_price->>'store_id')::uuid and deleted_at is null) then raise exception '門市不存在'; end if;
    insert into public.menu_store_prices(menu_item_id,store_id,price,is_active)
      values(v_id,(v_price->>'store_id')::uuid,(v_price->>'price')::numeric,coalesce((v_price->>'active')::boolean,true));
  end loop;
  return v_id;
end $$;
create function public.delete_menu_item(p_id uuid) returns void
language plpgsql security definer set search_path to 'public','pg_temp' as $$
begin
  if auth.uid() is null or not public.has_permission('settings','delete') then raise exception '沒有刪除菜單權限'; end if;
  update public.menu_items set deleted_at=now(),is_active=false,updated_at=now() where id=p_id and deleted_at is null;
end $$;

create function public.save_business_day_v6(
  p_business_date date, p_store_id uuid, p_cash_amount numeric,
  p_electronic_payment_amount numeric, p_delivery_platform_amount numeric,
  p_employee_meal_card_amount numeric, p_monthly_customer_amount numeric,
  p_pending_settlement_amount numeric, p_note text, p_attendance jsonb,
  p_products jsonb, p_menus jsonb
) returns jsonb language plpgsql security invoker set search_path to 'public','pg_temp' as $$
declare v_result jsonb; v_id uuid; v_item jsonb; v_menu record; v_sale_id uuid; v_quantity integer;
begin
  if auth.uid() is null then raise exception '尚未登入'; end if;
  if jsonb_typeof(coalesce(p_menus,'[]'::jsonb)) <> 'array' then raise exception '菜單餐數格式錯誤'; end if;
  if (select count(*) from jsonb_array_elements(coalesce(p_menus,'[]'::jsonb))) <>
     (select count(distinct j->>'menu_item_id') from jsonb_array_elements(coalesce(p_menus,'[]'::jsonb)) j) then raise exception '菜單品項不可重複'; end if;
  -- The existing function enforces business and attendance permissions atomically.
  v_result := public.save_business_day_v5(p_business_date,p_store_id,p_cash_amount,
    p_electronic_payment_amount,p_delivery_platform_amount,p_employee_meal_card_amount,
    p_monthly_customer_amount,p_pending_settlement_amount,p_note,p_attendance,p_products);
  v_id := (v_result->>'business_record_id')::uuid;
  delete from public.business_menu_sales where business_record_id=v_id;
  for v_item in select value from jsonb_array_elements(coalesce(p_menus,'[]'::jsonb)) loop
    if coalesce(v_item->>'quantity','') !~ '^[1-9][0-9]*$' then raise exception '菜單餐數須為正整數'; end if;
    v_quantity := (v_item->>'quantity')::integer;
    select m.id,m.code,m.name,sp.price into v_menu
    from public.menu_items m join public.menu_store_prices sp on sp.menu_item_id=m.id
    where m.id=(v_item->>'menu_item_id')::uuid and m.deleted_at is null and m.is_active
      and sp.store_id=p_store_id and sp.is_active;
    if not found then raise exception '菜單未於此門市啟用'; end if;
    if not exists(select 1 from public.menu_recipes where menu_item_id=v_menu.id) then raise exception '菜單尚未設定原料'; end if;
    insert into public.business_menu_sales(business_record_id,store_id,business_date,menu_item_id,
      menu_code_snapshot,menu_name_snapshot,quantity,unit_price_snapshot,unit_food_cost_snapshot)
    select v_id,p_store_id,p_business_date,v_menu.id,v_menu.code,v_menu.name,v_quantity,v_menu.price,
      coalesce(sum(r.quantity_base*p.reference_cost),0)
    from public.menu_recipes r join public.products p on p.id=r.product_id where r.menu_item_id=v_menu.id
    returning id into v_sale_id;
    insert into public.business_menu_sale_ingredients(sale_id,product_id,product_name_snapshot,
      unit_name_snapshot,quantity_base_per_meal_snapshot,reference_cost_snapshot)
    select v_sale_id,p.id,p.name,coalesce(u.name,'單位'),r.quantity_base,p.reference_cost
    from public.menu_recipes r join public.products p on p.id=r.product_id
    left join public.units u on u.id=p.base_unit_id where r.menu_item_id=v_menu.id;
  end loop;
  return v_result;
end $$;

revoke all on function public.save_menu_item(jsonb),public.delete_menu_item(uuid),
  public.save_business_day_v6(date,uuid,numeric,numeric,numeric,numeric,numeric,numeric,text,jsonb,jsonb,jsonb)
  from public,anon;
grant execute on function public.save_menu_item(jsonb),public.delete_menu_item(uuid),
  public.save_business_day_v6(date,uuid,numeric,numeric,numeric,numeric,numeric,numeric,text,jsonb,jsonb,jsonb)
  to authenticated;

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
    coalesce(pr.qty,0),coalesce(wa.qty,0),coalesce(sa.qty,0)+coalesce(ma.qty,0),
    case when c.count_date is null then null
      else c.quantity+coalesce(pr.qty,0)-coalesce(wa.qty,0)-coalesce(sa.qty,0)-coalesce(ma.qty,0) end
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
  left join lateral (
    select sum(ms.quantity*mi.quantity_base_per_meal_snapshot) qty
    from public.business_menu_sale_ingredients mi
    join public.business_menu_sales ms on ms.id=mi.sale_id
    join public.business_records br on br.id=ms.business_record_id and br.deleted_at is null
    where ms.store_id=p_store_id and mi.product_id=p.id
      and ms.business_date>coalesce(c.count_date,p_as_of) and ms.business_date<=p_as_of
  ) ma on true
  where p.deleted_at is null and p.is_active;
end $$;
revoke all on function public.get_inventory_snapshot(uuid,date) from public,anon;
grant execute on function public.get_inventory_snapshot(uuid,date) to authenticated;
