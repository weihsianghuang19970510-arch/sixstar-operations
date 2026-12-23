-- Preserve the pre-cutover rule once per category. No historical purchase is updated.
alter table public.purchase_categories
  add column is_packaging boolean not null default false,
  add column legacy_cost_bucket text check (legacy_cost_bucket in ('food','packaging','other'));
alter table public.purchases
  add column cost_bucket_snapshot text check (cost_bucket_snapshot in ('food','packaging','other'));

update public.purchase_categories
set is_packaging = (code = 'packaging' or btrim(name) = '包材'),
    legacy_cost_bucket = case
      when counts_as_food_cost then 'food'
      when code = 'packaging' or btrim(name) = '包材' then 'packaging'
      else 'other' end;

create function public.freeze_purchase_category_baseline()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  new.legacy_cost_bucket := old.legacy_cost_bucket;
  return new;
end;
$$;
revoke execute on function public.freeze_purchase_category_baseline() from public, anon, authenticated;
create trigger freeze_purchase_category_baseline before update on public.purchase_categories
  for each row execute function public.freeze_purchase_category_baseline();

-- Only future purchases use the new dry-food rule.
update public.purchase_categories set counts_as_food_cost = true
where name = '乾貨' and deleted_at is null and not counts_as_food_cost;

insert into public.purchase_categories(code,name,counts_as_food_cost,is_system,sort_order)
select v.code,v.name,v.food,false, v.ord
from (values ('seasoning','調味料',true,100), ('cooking_oil','食用油',true,110),
             ('cleaning','清潔用品',false,120), ('hardware','五金耗材',false,130)) v(code,name,food,ord)
where not exists (select 1 from public.purchase_categories c where c.name=v.name and c.deleted_at is null)
on conflict (code) do nothing;

create table public.supplier_purchase_categories (
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  category_id uuid not null references public.purchase_categories(id) on delete restrict,
  primary key (supplier_id, category_id)
);
create index supplier_purchase_categories_category_idx
  on public.supplier_purchase_categories(category_id,supplier_id);
alter table public.supplier_purchase_categories enable row level security;
revoke all on public.supplier_purchase_categories from public, anon, authenticated;
grant select, insert, delete on public.supplier_purchase_categories to authenticated;
create policy supplier_categories_read on public.supplier_purchase_categories
  for select to authenticated using (
    (select public.is_active_user()) and exists (
      select 1 from public.suppliers s where s.id=supplier_id and s.deleted_at is null
    )
  );
create policy supplier_categories_add on public.supplier_purchase_categories
  for insert to authenticated with check (
    exists (select 1 from public.suppliers s where s.id=supplier_id and s.deleted_at is null
      and ((select public.has_permission('settings','update')) or
           ((select public.has_permission('settings','create')) and s.created_at=transaction_timestamp())))
    and exists (select 1 from public.purchase_categories c where c.id=category_id and c.deleted_at is null)
  );
create policy supplier_categories_remove on public.supplier_purchase_categories
  for delete to authenticated using ((select public.has_permission('settings','update')));

insert into public.supplier_purchase_categories(supplier_id,category_id)
select s.id,s.default_category_id from public.suppliers s
where s.default_category_id is not null and s.deleted_at is null;
-- Existing mixed-delivery suppliers retain their names and original associations.
insert into public.supplier_purchase_categories(supplier_id,category_id)
select s.id,c.id from public.suppliers s cross join public.purchase_categories c
where s.name in ('宇豐商行','永豐','美食家(乾貨)','美食家(百貨)')
  and s.is_active and s.deleted_at is null and c.is_active and c.deleted_at is null
  and c.name in ('乾貨','包材','百貨','清潔用品','調味料','食用油')
on conflict do nothing;

-- All writes use existing caller permissions. Never commit only some memberships.
create function public.save_purchase_supplier(
  p_id uuid, p_name text, p_active boolean, p_codes text[]
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid;
  v_categories uuid[];
begin
  if nullif(btrim(p_name),'') is null then raise exception '請填寫供應商名稱'; end if;
  select array_agg(c.id order by array_position(p_codes,c.code)) into v_categories
  from public.purchase_categories c where c.code=any(p_codes) and c.deleted_at is null;
  if coalesce(cardinality(v_categories),0)=0 or cardinality(v_categories)<>cardinality(p_codes) then
    raise exception '請選擇有效的進貨分類';
  end if;
  if p_id is null then
    insert into public.suppliers(name,default_category_id,is_active)
    values (btrim(p_name),v_categories[1],p_active) returning id into v_id;
  else
    update public.suppliers set name=btrim(p_name), default_category_id=v_categories[1],is_active=p_active
    where id=p_id and deleted_at is null returning id into v_id;
    if not found then raise exception '找不到供應商或無修改權限'; end if;
    delete from public.supplier_purchase_categories
    where supplier_id=v_id and not (category_id=any(v_categories));
  end if;
  insert into public.supplier_purchase_categories(supplier_id,category_id)
  select v_id,u.category_id from unnest(v_categories) as u(category_id)
  on conflict do nothing;
  return v_id;
end;
$$;
revoke all on function public.save_purchase_supplier(uuid,text,boolean,text[]) from public, anon;
grant execute on function public.save_purchase_supplier(uuid,text,boolean,text[]) to authenticated;

-- The old default remains valid for clients that were open before deployment.
create or replace function public.validate_purchase_supplier()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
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
revoke execute on function public.validate_purchase_supplier() from public, anon, authenticated;

create function public.stamp_purchase_cost_bucket()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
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
revoke execute on function public.stamp_purchase_cost_bucket() from public, anon, authenticated;
create trigger trg_stamp_purchase_cost_bucket before insert or update on public.purchases
  for each row execute function public.stamp_purchase_cost_bucket();
notify pgrst, 'reload schema';
