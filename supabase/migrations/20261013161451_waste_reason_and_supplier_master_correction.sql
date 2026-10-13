alter table public.waste_records
  add column if not exists reason text not null default '報廢';

alter table public.waste_records
  drop constraint if exists waste_records_reason_check;

alter table public.waste_records
  add constraint waste_records_reason_check
  check (reason in ('報廢', '員工餐', '檢體'));

-- Correct the master-data labels without changing amounts or product cost snapshots.
update public.purchase_categories
set name = '公司'
where code = 'company' and name = '卜蜂' and deleted_at is null;

update public.suppliers
set name = '卜蜂'
where name = '公司'
  and default_category_id = (select id from public.purchase_categories where code = 'company' and deleted_at is null limit 1)
  and deleted_at is null;

update public.purchases p
set category_name_snapshot = '公司',
    supplier_name_snapshot = '卜蜂'
from public.purchase_categories c
where p.category_id = c.id
  and c.code = 'company'
  and p.supplier_name_snapshot = '公司'
  and p.deleted_at is null;
