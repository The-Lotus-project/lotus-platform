-- LOTUS emergency: turn the Main Website Switch back ON from the
-- Supabase SQL Editor (for example if no Super Admin can sign in).
-- Changes only the one switch setting.
insert into public.app_settings (key, value, updated_at)
values ('website_online', 'true', now())
on conflict (key) do update set value = 'true', updated_at = now()
returning key, value;
-- It must return: website_online | true
