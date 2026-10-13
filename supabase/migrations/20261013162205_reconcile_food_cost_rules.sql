-- Preserve the classifications selected in system settings before the category
-- and supplier flags became the authoritative source of food-cost rules.
update public.purchase_categories c
set counts_as_food_cost = coalesce(a.value->'foodCostCategories' ? c.code, false)
from public.app_settings a
where a.setting_key = 'system'
  and c.deleted_at is null;

update public.suppliers s
set counts_as_food_cost = c.counts_as_food_cost
from public.purchase_categories c
where s.default_category_id = c.id
  and s.deleted_at is null;
