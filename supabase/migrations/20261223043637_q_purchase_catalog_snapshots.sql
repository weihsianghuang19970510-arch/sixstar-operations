-- Keep the legacy NOT NULL category FK for old clients and reports.
-- This inactive marker has no costing rule. The Q snapshots are authoritative.
insert into public.purchase_categories
  (code,name,is_active,is_system,sort_order,counts_as_food_cost,is_packaging)
values ('q_catalog','Q 碼驗收',false,true,9900,false,false);

create table public.q_purchase_items (
  code text primary key check(code ~ '^Q[0-9]{5}$'),
  name text not null default '' check(length(name)<=160),
  aliases text not null default '' check(length(aliases)<=500),
  kind text not null check(kind in ('食材','餐點包材','飲品','飲品包材','營運用品','停用','保留')),
  category text not null default '' check(length(category)<=80),
  detail text not null default '' check(length(detail)<=80),
  default_unit text not null default '' check(length(default_unit)<=20),
  is_active boolean not null default false,
  conversions jsonb not null default '[]'::jsonb check(jsonb_typeof(conversions)='array'),
  updated_at timestamptz not null default now(),
  check(not is_active or (btrim(name)<>'' and btrim(category)<>'' and btrim(detail)<>'' and kind not in ('停用','保留')))
);
alter table public.q_purchase_items enable row level security;
revoke all on public.q_purchase_items from public,anon,authenticated;
grant select,insert on public.q_purchase_items to authenticated;
grant update(name,aliases,kind,category,detail,default_unit,is_active,conversions) on public.q_purchase_items to authenticated;
create policy q_items_view on public.q_purchase_items for select to authenticated using((select public.is_active_user()));
create policy q_items_create on public.q_purchase_items for insert to authenticated with check((select public.has_permission('settings','update')));
create policy q_items_update on public.q_purchase_items for update to authenticated using((select public.has_permission('settings','update'))) with check((select public.has_permission('settings','update')));
create trigger q_items_updated before update on public.q_purchase_items for each row execute function public.set_updated_at();

alter table public.purchases
  add column q_code text references public.q_purchase_items(code),
  add column q_unit_price numeric(16,6),
  add column q_kind_snapshot text,
  add column q_detail_snapshot text,
  add column q_base_unit_snapshot text,
  add column receipt_id uuid;
create index purchases_q_code_idx on public.purchases(q_code) where q_code is not null;
create index purchases_receipt_idx on public.purchases(receipt_id) where receipt_id is not null;

-- prepare_purchase runs first. It continues to own the company product path.
create or replace function public.stamp_purchase_cost_bucket() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  item public.q_purchase_items%rowtype;
  marker boolean;
  keep_item boolean := false;
  keep_unit boolean := false;
  factor numeric;
  base text;
  u text;
begin
  select c.code='q_catalog' into marker from public.purchase_categories c where c.id=new.category_id;
  if tg_op='UPDATE' then
    if (old.q_code is null) <> (new.q_code is null) then
      raise exception '既有單據不可切換品項資料庫，請另建新單';
    end if;
    new.receipt_id:=old.receipt_id;
    keep_item:=new.q_code is not null and new.q_code=old.q_code;
  end if;
  if new.q_code is not null then
    if marker is not true or new.product_id is not null or new.unit_id is not null then
      raise exception 'Q 碼與公司品項不得混用';
    end if;
    if tg_op='INSERT' or new.supplier_id is distinct from old.supplier_id or not keep_item then
      if not exists(select 1 from public.suppliers s
        where s.id=new.supplier_id and s.is_active and s.deleted_at is null
        and not exists(select 1 from public.purchase_categories c where c.code='company' and
          (c.id=s.default_category_id or exists(select 1 from public.supplier_purchase_categories l where l.supplier_id=s.id and l.category_id=c.id)))) then
        raise exception '請選擇有效的非卜蜂供應商';
      end if;
    end if;
    u:=btrim(new.unit_name_snapshot);
    if coalesce(u,'') in ('','依單據','—') or length(u)>20 then raise exception '請填寫單位'; end if;
    if new.quantity is null or new.quantity<=0 or new.quantity='NaN'::numeric or
       new.q_unit_price is null or new.q_unit_price<=0 or new.q_unit_price='NaN'::numeric then
      raise exception '數量及單價必須大於零';
    end if;
    select * into item from public.q_purchase_items i where i.code=new.q_code;
    if not found or (not keep_item and not item.is_active) then raise exception '此 Q 碼尚未建檔或已停用'; end if;
    new.product_code_snapshot:=new.q_code;
    new.unit_name_snapshot:=u;
    if keep_item then
      new.product_name_snapshot:=old.product_name_snapshot;
      new.q_kind_snapshot:=old.q_kind_snapshot;
      new.category_name_snapshot:=old.category_name_snapshot;
      new.q_detail_snapshot:=old.q_detail_snapshot;
      keep_unit:=old.unit_name_snapshot=u and old.supplier_id is not distinct from new.supplier_id;
      if old.supplier_id is not distinct from new.supplier_id then new.supplier_name_snapshot:=old.supplier_name_snapshot; end if;
    else
      new.product_name_snapshot:=item.name;
      new.q_kind_snapshot:=item.kind;
      new.category_name_snapshot:=item.category;
      new.q_detail_snapshot:=item.detail;
    end if;
    new.cost_bucket_snapshot:=case new.q_kind_snapshot when '食材' then 'food' when '餐點包材' then 'packaging' else 'other' end;
    if keep_unit then
      base:=old.q_base_unit_snapshot;
      factor:=old.conversion_snapshot;
    elsif u in ('公斤','kg','KG','台斤','臺斤','斤','公克','克','g','毫克') then
      base:='公斤';
      factor:=case when u in ('台斤','臺斤','斤') then 0.6 when u in ('公克','克','g') then 0.001 when u='毫克' then 0.000001 else 1 end;
    elsif u in ('公升','L','升','毫升','ml','cc') then
      base:='公升';
      factor:=case when u in ('毫升','ml','cc') then 0.001 else 1 end;
    else
      select e->>'baseUnit',(e->>'factor')::numeric into base,factor
      from jsonb_array_elements(item.conversions) e
      where e->>'unit'=u and e->>'supplierId' in ('', new.supplier_id::text)
      order by (e->>'supplierId'=new.supplier_id::text) desc limit 1;
    end if;
    if factor is not null and (factor<=0 or factor>=100000000 or factor<>round(factor,6) or coalesce(btrim(base),'')='' or length(base)>20) then
      raise exception '此品項的單位換算設定不正確';
    end if;
    new.q_base_unit_snapshot:=base;
    new.conversion_snapshot:=factor;
    new.base_quantity_snapshot:=new.quantity*factor;
    new.amount:=round(new.quantity*new.q_unit_price,2);
    if new.amount<=0 then raise exception '金額須達 0.01 元'; end if;
    return new;
  end if;
  if marker then raise exception '請先選擇驗收品項'; end if;
  new.q_kind_snapshot:=null;
  new.q_detail_snapshot:=null;
  new.q_unit_price:=null;
  new.q_base_unit_snapshot:=null;
  if tg_op='UPDATE' and new.category_id=old.category_id then
    new.cost_bucket_snapshot := old.cost_bucket_snapshot;
    return new;
  end if;
  select case when c.counts_as_food_cost then 'food'
              when c.is_packaging then 'packaging' else 'other' end
    into new.cost_bucket_snapshot
    from public.purchase_categories c
    where c.id=new.category_id and c.is_active and c.deleted_at is null;
  if not found then raise exception '進貨分類已停用，請重新選擇'; end if;
  if tg_op='UPDATE' and new.product_id is null then
    new.product_code_snapshot := null;
    new.product_name_snapshot := null;
    new.unit_name_snapshot := null;
  end if;
  return new;
end;
$$;

create or replace function public.validate_purchase_supplier() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  -- Q suppliers are checked in the snapshot trigger even on a code-only update.
  if new.q_code is not null then return new; end if;
  if tg_op='UPDATE' and new.category_id=old.category_id
     and new.supplier_id is not distinct from old.supplier_id then return new; end if;
  if new.supplier_id is null then raise exception '請選擇供應商'; end if;
  if not exists (
    select 1 from public.suppliers s
    where s.id=new.supplier_id and s.is_active and s.deleted_at is null and
      (s.default_category_id=new.category_id or exists (
        select 1 from public.supplier_purchase_categories sc
        where sc.supplier_id=s.id and sc.category_id=new.category_id))
  ) then raise exception '供應商不屬於此分類或已停用'; end if;
  return new;
end;
$$;
