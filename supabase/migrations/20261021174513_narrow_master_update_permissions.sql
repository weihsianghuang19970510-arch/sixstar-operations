-- Only suppliers use a soft-delete UPDATE. Other master-data tables require
-- settings.update for edits and settings.delete for physical deletes.
do $$
declare table_name text;
begin
  foreach table_name in array array['products','stores','units','purchase_categories','variable_cost_categories'] loop
    execute format('drop policy if exists %I on public.%I', table_name || '_delegated_update', table_name);
    execute format('create policy %I on public.%I for update to authenticated using (has_permission(''settings'', ''update'')) with check (has_permission(''settings'', ''update''))', table_name || '_delegated_update', table_name);
  end loop;
end $$;
