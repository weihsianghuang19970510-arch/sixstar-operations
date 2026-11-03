-- INSERT ... ON CONFLICT requires INSERT even when an existing count is only updated.
-- Separate the branches so delegated update-only permissions work as intended.
create or replace function public.save_inventory_counts(p_store_id uuid, p_count_date date, p_rows jsonb)
returns integer language plpgsql set search_path to 'public','pg_temp' as $$
declare v_item jsonb; v_product_id uuid; v_quantity numeric; v_saved integer := 0; v_existing_id uuid;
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
    select id into v_existing_id from public.inventory_counts
      where store_id=p_store_id and product_id=v_product_id and count_date=p_count_date for update;
    if v_existing_id is null then
      insert into public.inventory_counts (store_id,product_id,count_date,quantity,note)
      values (p_store_id,v_product_id,p_count_date,v_quantity,nullif(btrim(v_item->>'note'),''));
    else
      update public.inventory_counts set quantity=v_quantity,note=nullif(btrim(v_item->>'note'),''),
        updated_at=now(),updated_by=auth.uid() where id=v_existing_id;
    end if;
    v_saved := v_saved+1;
  end loop;
  return v_saved;
end $$;
