-- Super administrators have implicit master-data rights even without role_permissions rows.
create or replace function public.save_menu_item(p_item jsonb) returns uuid
language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare v_id uuid; v_code text; v_name text; v_recipe jsonb; v_price jsonb;
begin
  if auth.uid() is null then raise exception '尚未登入'; end if;
  v_id := nullif(p_item->>'id','')::uuid;
  if v_id is null then
    if not (public.is_super_admin() or public.has_permission('settings','create')) then raise exception '沒有新增菜單權限'; end if;
  elsif not (public.is_super_admin() or public.has_permission('settings','update')) then raise exception '沒有修改菜單權限'; end if;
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
create or replace function public.delete_menu_item(p_id uuid) returns void
language plpgsql security definer set search_path to 'public','pg_temp' as $$
begin
  if auth.uid() is null or not (public.is_super_admin() or public.has_permission('settings','delete')) then raise exception '沒有刪除菜單權限'; end if;
  update public.menu_items set deleted_at=now(),is_active=false,updated_at=now() where id=p_id and deleted_at is null;
end $$;
