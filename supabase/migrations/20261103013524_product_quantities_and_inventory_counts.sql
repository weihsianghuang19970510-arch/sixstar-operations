-- Daily product counts belong to a business day and carry no price.
create table public.business_product_quantities (
  id uuid primary key default gen_random_uuid(),
  business_record_id uuid not null references public.business_records(id),
  store_id uuid not null references public.stores(id),
  business_date date not null,
  product_id uuid not null references public.products(id),
  product_code_snapshot text not null,
  product_name_snapshot text not null,
  unit_name_snapshot text not null,
  quantity numeric(14,3) not null check (quantity > 0),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (business_record_id, product_id)
);
create index business_product_quantities_store_date_idx on public.business_product_quantities (store_id, business_date);
alter table public.business_product_quantities enable row level security;
grant select, insert, delete on public.business_product_quantities to authenticated;
grant select, insert, delete on public.business_product_quantities to service_role;
create policy business_product_quantities_select on public.business_product_quantities for select to authenticated
  using (public.can_access_store(store_id, 'business_records', 'view'));
create policy business_product_quantities_insert on public.business_product_quantities for insert to authenticated
  with check (
    created_by = auth.uid() and exists (
      select 1 from public.business_records br where br.id = business_record_id
        and br.store_id = store_id and br.business_date = business_date and br.deleted_at is null
        and (public.can_access_store(store_id, 'business_records', 'update') or
          (br.created_by = auth.uid() and br.created_at = transaction_timestamp()
           and public.can_access_store(store_id, 'business_records', 'create')))
    )
  );
create policy business_product_quantities_delete on public.business_product_quantities for delete to authenticated
  using (exists (
    select 1 from public.business_records br where br.id = business_record_id
      and br.store_id = store_id and br.deleted_at is null
      and (public.can_access_store(store_id, 'business_records', 'update') or
        (br.created_by = auth.uid() and br.created_at = transaction_timestamp()
         and public.can_access_store(store_id, 'business_records', 'create')))
  ));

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
         product_name_snapshot,unit_name_snapshot,quantity)
      select v_id,p_store_id,p_business_date,p.id,p.code,p.name,coalesce(u.name,'單位'),v_quantity
      from public.products p left join public.units u on u.id=p.base_unit_id
      where p.id=v_product_id;
    end if;
  end loop;
  return v_result;
end $$;
revoke all on function public.save_business_day_v5(date,uuid,numeric,numeric,numeric,numeric,numeric,numeric,text,jsonb,jsonb) from public, anon;
grant execute on function public.save_business_day_v5(date,uuid,numeric,numeric,numeric,numeric,numeric,numeric,text,jsonb,jsonb) to authenticated;

-- Counts are end-of-day physical baselines, not inferred from accounting values.
create table public.inventory_counts (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id),
  product_id uuid not null references public.products(id),
  count_date date not null,
  quantity numeric(14,3) not null check (quantity >= 0),
  note text,
  created_by uuid not null default auth.uid(),
  updated_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (store_id, product_id, count_date)
);
create index inventory_counts_store_date_idx on public.inventory_counts (store_id,count_date desc);
alter table public.inventory_counts enable row level security;
grant select, insert, update, delete on public.inventory_counts to authenticated;
grant select, insert, update, delete on public.inventory_counts to service_role;
create policy inventory_counts_select on public.inventory_counts for select to authenticated
  using (public.can_access_store(store_id,'purchases','view'));
create policy inventory_counts_insert on public.inventory_counts for insert to authenticated
  with check (created_by=auth.uid() and public.can_access_store(store_id,'purchases','create'));
create policy inventory_counts_update on public.inventory_counts for update to authenticated
  using (public.can_access_store(store_id,'purchases','update'))
  with check (public.can_access_store(store_id,'purchases','update'));
create policy inventory_counts_delete on public.inventory_counts for delete to authenticated
  using (public.can_access_store(store_id,'purchases','delete'));

create or replace function public.save_inventory_counts(p_store_id uuid, p_count_date date, p_rows jsonb)
returns integer language plpgsql set search_path to 'public','pg_temp' as $$
declare v_item jsonb; v_product_id uuid; v_quantity numeric; v_saved integer := 0;
begin
  if auth.uid() is null then raise exception '尚未登入'; end if;
  if p_store_id is null or p_count_date is null then raise exception '請選擇門市與盤點日期'; end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception '盤點資料格式錯誤'; end if;
  if (select count(*) from jsonb_array_elements(p_rows)) <>
     (select count(distinct j->>'product_id') from jsonb_array_elements(p_rows) j) then
    raise exception '盤點品項不可重複'; end if;
  for v_item in select value from jsonb_array_elements(p_rows) loop
    if coalesce(v_item->>'quantity','') !~ '^[0-9]+(\.[0-9]{1,3})?$' then
      raise exception '盤點數量須為非負數，最多三位小數'; end if;
    v_product_id := (v_item->>'product_id')::uuid;
    v_quantity := (v_item->>'quantity')::numeric;
    if not exists (select 1 from public.products where id=v_product_id and deleted_at is null) then
      raise exception '盤點品項不存在'; end if;
    insert into public.inventory_counts (store_id,product_id,count_date,quantity,note)
    values (p_store_id,v_product_id,p_count_date,v_quantity,nullif(btrim(v_item->>'note'),''))
    on conflict (store_id,product_id,count_date) do update
      set quantity=excluded.quantity,note=excluded.note,updated_at=now(),updated_by=auth.uid();
    v_saved := v_saved+1;
  end loop;
  return v_saved;
end $$;
revoke all on function public.save_inventory_counts(uuid,date,jsonb) from public, anon;
grant execute on function public.save_inventory_counts(uuid,date,jsonb) to authenticated;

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
    select sum(x.quantity) qty from public.business_product_quantities x
    join public.business_records br on br.id=x.business_record_id and br.deleted_at is null
    where x.store_id=p_store_id and x.product_id=p.id
      and x.business_date>coalesce(c.count_date,p_as_of) and x.business_date<=p_as_of
  ) sa on true
  where p.deleted_at is null and p.is_active;
end $$;
revoke all on function public.get_inventory_snapshot(uuid,date) from public, anon;
grant execute on function public.get_inventory_snapshot(uuid,date) to authenticated;

-- Prevent anonymous calls to the existing privileged settings RPC.
revoke all on function public.save_system_settings(jsonb) from public, anon;
grant execute on function public.save_system_settings(jsonb) to authenticated;
