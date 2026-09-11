insert into public.app_settings (setting_key, setting_group, name, value, is_system, is_editable, is_public)
values ('system', 'system', '整合管理設定', '{}'::jsonb, true, true, false)
on conflict (setting_key) do nothing;

drop policy if exists app_settings_authorized_update on public.app_settings;
create policy app_settings_authorized_update
on public.app_settings
for update
to authenticated
using (
  setting_key = 'system'
  and public.is_active_user()
  and public.has_permission('settings', 'update')
)
with check (
  setting_key = 'system'
  and public.is_active_user()
  and public.has_permission('settings', 'update')
);
