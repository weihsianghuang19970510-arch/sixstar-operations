-- Menu management is delegated independently from all other system settings.
insert into public.permissions(module_key,action_key,module_name,action_name,is_system,is_active,sort_order)
select 'menu',v.action_key,'菜單品項',v.action_name,true,true,135
from (values ('view','查看'),('create','新增'),('update','修改'),('delete','刪除'),('export','匯出')) v(action_key,action_name)
on conflict(module_key,action_key) do nothing;

drop policy menu_items_read on public.menu_items;
create policy menu_items_read on public.menu_items for select to authenticated using (
  public.is_super_admin() or exists (
    select 1 from public.menu_store_prices sp where sp.menu_item_id=id
      and (public.can_access_store(sp.store_id,'menu','view') or
        (sp.is_active and public.can_access_store(sp.store_id,'business_records','view')))));
drop policy menu_recipes_read on public.menu_recipes;
create policy menu_recipes_read on public.menu_recipes for select to authenticated using (
  public.is_super_admin() or exists (
    select 1 from public.menu_store_prices sp where sp.menu_item_id=menu_recipes.menu_item_id
      and (public.can_access_store(sp.store_id,'menu','view') or
        (sp.is_active and public.can_access_store(sp.store_id,'business_records','view')))));
drop policy menu_store_prices_read on public.menu_store_prices;
create policy menu_store_prices_read on public.menu_store_prices for select to authenticated using (
  public.is_super_admin() or public.can_access_store(store_id,'menu','view') or
  public.can_access_store(store_id,'business_records','view'));
create or replace function public.save_menu_item(p_item jsonb) returns uuid
language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare v_id uuid; v_code text; v_name text; v_recipe jsonb; v_price jsonb;
begin
  if auth.uid() is null then raise exception '尚未登入'; end if;
  v_id := nullif(p_item->>'id','')::uuid;
  if v_id is null then
    if not (public.is_super_admin() or public.has_permission('menu','create')) then raise exception '沒有新增菜單權限'; end if;
  elsif not (public.is_super_admin() or public.has_permission('menu','update')) then raise exception '沒有修改菜單權限'; end if;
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
    if not public.can_access_store((v_price->>'store_id')::uuid,'menu',case when p_item->>'id' is null then 'create' else 'update' end) then
      raise exception '沒有管理此門市菜單的權限'; end if;
    insert into public.menu_store_prices(menu_item_id,store_id,price,is_active)
      values(v_id,(v_price->>'store_id')::uuid,(v_price->>'price')::numeric,coalesce((v_price->>'active')::boolean,true))
      on conflict(menu_item_id,store_id) do update set price=excluded.price,is_active=excluded.is_active;
  end loop;
  return v_id;
end $$;
create or replace function public.delete_menu_item(p_id uuid) returns void
language plpgsql security definer set search_path to 'public','pg_temp' as $$
begin
  if auth.uid() is null or not (public.is_super_admin() or public.has_permission('menu','delete')) then raise exception '沒有刪除菜單權限'; end if;
  update public.menu_items set deleted_at=now(),is_active=false,updated_at=now() where id=p_id and deleted_at is null;
end $$;
