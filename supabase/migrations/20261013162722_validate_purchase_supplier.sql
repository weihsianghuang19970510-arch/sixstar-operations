create or replace function public.validate_purchase_supplier()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_category uuid;
  v_active boolean;
begin
  if new.supplier_id is null then
    raise exception '請選擇供應商';
  end if;

  select default_category_id, is_active
    into v_category, v_active
  from public.suppliers
  where id = new.supplier_id and deleted_at is null;

  if v_category is distinct from new.category_id or not coalesce(v_active, false) then
    raise exception '供應商不屬於此分類或已停用';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_validate_purchase_supplier on public.purchases;
create trigger trg_validate_purchase_supplier
before insert or update of category_id, supplier_id on public.purchases
for each row execute function public.validate_purchase_supplier();
