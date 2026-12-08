-- LOTUS Admin Panel: make ONE existing administrator a Super Admin.
-- Run this in the Supabase SQL Editor AFTER the admin panel migration
-- (7-20261206000000_admin_panel.sql).
--
-- A Super Admin can turn the Main Website Switch ON/OFF and give or remove
-- admin roles. The account must already be a LOTUS administrator
-- (it must already be in admin_users). Changes nothing else.
--
-- Replace the email below with the login email of the account, then Run.
update public.admin_users a
   set role = 'super_admin'
  from auth.users u
 where u.id = a.user_id
   and lower(u.email) = lower('YOUR-LOGIN-EMAIL@example.com')
returning a.user_id, a.role;
-- It must return 1 row with role = super_admin.
-- 0 rows: the email is wrong, or that account is not an administrator yet
-- (run MAKE_ME_ADMIN.sql for it first).
