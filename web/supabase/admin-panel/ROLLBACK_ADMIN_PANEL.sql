-- LOTUS Admin Panel ROLLBACK (database part).
-- Use only if you need to undo the admin panel's database protections.
-- It does NOT delete any member, post, file, setting or audit entry.
--
-- What it does:
--   1. Turns the Main Website Switch ON.
--   2. Lifts every suspension's effect by removing the
--      "website on and account active" rules from all tables and storage.
-- What it keeps (harmless, unused by the old code): the role column,
-- the member_suspensions table and its rows, and the new functions.
--
-- Also roll the website code back to the previous deployment in Vercel
-- (Deployments -> previous one -> Promote / Instant Rollback).
begin;

insert into public.app_settings (key, value, updated_at)
values ('website_online', 'true', now())
on conflict (key) do update set value = 'true', updated_at = now();

do $$
declare r record;
begin
  for r in
    select schemaname, tablename from pg_policies
     where policyname = 'lotus: website on and account active'
  loop
    execute format('drop policy %I on %I.%I',
      'lotus: website on and account active', r.schemaname, r.tablename);
  end loop;
end $$;

commit;

-- Check: must return 0.
select count(*) as remaining_switch_rules
  from pg_policies where policyname = 'lotus: website on and account active';
