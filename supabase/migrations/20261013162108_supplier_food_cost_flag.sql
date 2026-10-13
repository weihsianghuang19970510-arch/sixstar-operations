alter table public.suppliers
  add column if not exists counts_as_food_cost boolean not null default false;

update public.suppliers s
set counts_as_food_cost = c.counts_as_food_cost
from public.purchase_categories c
where s.default_category_id = c.id
  and s.deleted_at is null;
