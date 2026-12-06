# LOTUS Admin Panel: final report (6 Dec 2026)

Status labels used below:

- **DONE + TESTED**: built, and an automated test actually ran and passed.
- **DONE, NOT VERIFIED ON REAL SUPABASE**: built and tested locally, but not yet run on your live Supabase or Vercel.
- **NOT DONE / LIMITATION**: deliberately left out or not possible here.

All tests were run in this session against a local copy of the production database schema (Postgres 16) and a local stand-in for Supabase. Nothing was run on your live website or live database.

---

## 1. Summary of the existing project audit

Before this work, LOTUS (branch `launch-prep`, PR #1) already had:

- An `admin_users` table and `is_lotus_admin()`: one kind of administrator, added by SQL.
- One `/admin` page inside the member layout. It held Creator Applications plus Members, Reports, Announcements, Feedback and Audit panels.
- An `audit_log` table, written by `lotus_audit()`, with triggers on `admin_users` and creator decisions.
- An `app_settings` table that nobody used yet.
- Row Level Security on all 37 tables, and SECURITY DEFINER functions that check permissions.
- Creator approval, which gates who may publish posts and reels.
- Hiding and deleting posts for admins, through the existing Reports workflow.

The following did not exist: separate admin routes, an admin login, a website on/off switch, Super Admin versus Admin roles, account suspension, a real-figures dashboard, admin search of all posts, and dark mode.

## 2. Completed features

| Feature | Route | Status |
|---|---|---|
| Admin login (refuses non-admins and signs them out) | `/admin/login` | DONE + TESTED |
| Access denied page for signed-in non-admins | `/admin/access-denied` | DONE + TESTED |
| Admin layout: green LOTUS branding, dark sidebar, light/dark toggle (remembered per browser) | all `/admin` pages | DONE + TESTED |
| Dashboard with real figures: total members, active members (signed in within 30 days, not suspended), suspended members, pending and under-review creator applications, published and hidden posts, open reports, website status, and the 8 latest admin actions | `/admin` | DONE + TESTED |
| Members: search, view profile, account status, last sign-in, verify, suspend (reason required) and reactivate, and give or remove the Admin or Super Admin role (Super Admin only). No deleting accounts, and nobody can change their own role or suspend themselves. | `/admin/members` | DONE + TESTED |
| Content: every post with All, Published and Hidden filters, text search, hide, publish again, delete (existing behaviour), plus the existing Reports, Announcements and Feedback tools | `/admin/content` | DONE + TESTED |
| Creator Applications: the existing system, moved here unchanged (not duplicated) | `/admin/creator-applications` | DONE + TESTED |
| Website Settings: MAIN WEBSITE SWITCH, plus a read-only list of current settings | `/admin/settings` | DONE + TESTED |
| Audit Logs in plain language | `/admin/audit-logs` | DONE + TESTED |
| Maintenance page (LOTUS orange; no internal details) and suspended-account page | `/maintenance` | DONE + TESTED |

The old `/admin` page inside the member layout was replaced by the new panel at the same address, so the sidebar's Admin link still works.

Nothing from the excluded list was built: no finance, donations management, AI moderation or empty "coming soon" menu items.

## 3. Modified files (all under `web/`)

- `utils/supabase/middleware.ts`: the website switch, suspension and admin checks on every request.
- `components/app/SessionProvider.tsx`: signed-out visitors on `/admin` go to `/admin/login`.
- `components/ui/ui.module.css` and `components/app/shell.module.css`: colours now come from variables, each with the old colour as its fallback. The member site looks the same; this only lets the admin pages use dark mode.
- `lib/lotus/types.ts`, `lib/lotus/api.ts` and `lib/lotus/supabaseApi.ts`: new admin data calls.
- `modules/admin/MembersPanel.tsx`: account status, roles, suspend and reactivate, and the phone layout.
- `modules/admin/AdminPanels.tsx`: the audit log in plain language and the phone layout.
- `modules/admin/admin.module.css`: theme colours, and tables become cards on phones.
- `modules/admin/AdminDashboard.tsx` was renamed to `modules/admin/CreatorApplications.tsx`; only its title changed.
- `app/(app)/admin/page.tsx` was removed and replaced by `app/admin/(panel)/page.tsx`.
- `supabase/tests/fixtures/00_supabase_stub.sql` and `tests/db/rls.test.ts`: test setup only.

## 4. New files

- **Server logic:** `lib/server/siteGate.ts`.
- **App pages:**
  - `app/admin/layout.tsx` and `app/admin/admin.css`;
  - `app/admin/(panel)/layout.tsx`, plus a `page.tsx` for each of the six sections;
  - `app/admin/login/page.tsx` and `app/admin/access-denied/page.tsx`;
  - `app/maintenance/page.tsx`, `SignOutButton.tsx` and `maintenance.css`.
- **Admin modules:** `modules/admin/` AdminShell, DashboardView, SettingsView, ContentView, AdminLogin and AccessDenied, plus `auditLabels.ts`, `adminShell.module.css` and `panel.module.css`.
- **Migration:** `supabase/migrations/20261206000000_admin_panel.sql`.
- **SQL scripts:** `supabase/admin-panel/MAKE_SUPER_ADMIN.sql`, `EMERGENCY_WEBSITE_ON.sql` and `ROLLBACK_ADMIN_PANEL.sql`.
- **Tests:** `tests/db/admin.test.ts` and `tests/unit/siteGate.test.ts`.
- **This report:** `ADMIN_PANEL.md`.

No new packages, paid services, third-party services or environment variables.

## 5. Database changes

All of these are in one migration, `20261206000000_admin_panel.sql`. It only adds things: it deletes, truncates and overwrites nothing, and it is safe to run twice.

- **`admin_users.role`**: either `admin` or `super_admin`. Every existing administrator stays `admin`. No one becomes Super Admin automatically.
- **New table `member_suspensions`**: who is suspended, why, by whom and when. Admins can read it; nobody can write to it directly.
- **New setting**: an `app_settings` row `website_online = true`. If the row is ever missing, the website counts as ON.
- **New functions**, each checking permission inside the database:
  - `set_website_online()`: Super Admin only.
  - `set_admin_role()`: Super Admin only.
  - `set_member_suspended()`: admins.
  - `admin_dashboard_stats()` and `admin_member_status()`: admins.
  - `admin_website_status()`.
  - `lotus_site_gate()`: tells the server only about the caller.
  - Helpers: `lotus_website_online()`, `lotus_access_ok()`, `is_lotus_super_admin()` and `is_member_suspended()`.
- **New rule on every table and on file storage (39 rules)**: "lotus: website on and account active". When the website is OFF, or the account is suspended, the database refuses every read and write for that account, even if someone bypasses the website. Administrators are not affected.
- **Messenger functions**: `start_direct_conversation`, `mark_conversation_read` and `messenger_unread_count` gained the same check.

Verified locally: running the migration on a copy of production twice, then rolling it back and running it again, kept every row.

## 6. Security and permissions

- **Two roles:**
  - **Super Admin** can do everything, including the website switch and roles.
  - **Admin** can do everything except the switch and roles.
  - Ordinary members cannot open the panel. DONE + TESTED.
- **Every action is checked twice**: on the server (the page layout and the middleware) and inside the database functions. A member calling the database directly is refused. DONE + TESTED.
- **Role safeguards** (DONE + TESTED):
  - Nobody can change their own role.
  - The last Super Admin cannot be removed.
  - A suspended account cannot be given a role.
  - An administrator cannot be suspended until a Super Admin removes their role.
- **Audit log entries** (DONE + TESTED) are written for role changes, suspensions and reactivations, creator decisions, hiding, restoring and deleting posts, and every switch ON or OFF.
- **No secrets in browser code.** The panel uses only the public Supabase key and the signed-in user's own session. The service-role key is not used.
- **Search engines are told not to index** `/admin` and `/maintenance`.

## 7. Main Website Switch: how it works

1. The switch is stored in the database (`app_settings`). It survives restarts and redeploys, and turning it ON takes effect on the next page load with no redeploy.
2. **On every request, the server asks the database** whether the website is on, whether this person is signed in, and whether they are an admin or suspended.
   - If the website is OFF and the person is not an admin, every page shows the maintenance page with status 503, and every API returns 503. That covers public pages, member pages, login, sign-up, direct links and people already signed in.
3. **The database enforces it too**, so the Supabase API refuses data even to someone who skips the website.
4. **Admins still reach the Admin Panel** (`/admin/login` stays open) and can turn the website back ON.
5. **Only a Super Admin can change the switch.** It asks for confirmation, and each change is logged with who and when.
6. **Failure safety.** If the server cannot read the setting because of a database or configuration error, it shows the maintenance page rather than opening the site ("fail closed"). Before the migration is installed, the site works exactly as today.
7. **Suspended members** see "This account is suspended" with a Sign out button, and the database refuses their data.

## 8. Desktop, tablet and mobile results

The automated browser run (Playwright, Chromium) covered all six admin pages at three sizes: desktop 1440×900, tablet 820×1180 and mobile 390×844.

- **No horizontal scrolling** on any page at any size. DONE + TESTED.
- **Desktop** shows the full sidebar. **Tablet** shows an icon rail. **Mobile** shows a menu button with a slide-out drawer, and tables become cards. DONE + TESTED.
- The member detail dialog and the mobile menu work on phones. DONE + TESTED.
- 43 screenshots are in the `screenshots` folder of this delivery.
- Not tested: Safari or Firefox engines, and real phones.

## 9. Light and dark mode results

- All six pages were captured in both light and dark mode at all three sizes (36 screenshots) and checked by eye. DONE + TESTED.
- The theme toggle works and is remembered, with no flash on load. DONE + TESTED.
- Dark mode applies only to the Admin Panel. The member website is unchanged.

## 10. Regression results

| Check | Result |
|---|---|
| Database tests (151 existing + 48 new), on production, existing and fresh setups | 199 / 199 passed |
| Unit tests | 57 / 57 passed |
| TypeScript check | no errors |
| ESLint | 0 errors (warnings only, same kind as existing code) |
| Production build (`next build`) | succeeded |
| Browser end-to-end checks | 143 / 143 passed |

The browser run included these regression checks:

- feed, profile and other member pages still load;
- login works;
- `/auth/confirm` works;
- creator approval still lets an approved member publish, and an unapproved member still cannot;
- Reports, Announcements and Feedback still load;
- switching OFF and then ON gives the same member their session back.

## 11. Remaining issues and limitations

1. **Not yet run on your live Supabase or Vercel.** The local stand-in is close but not identical. NOT VERIFIED.
2. **No Super Admin until you run `MAKE_SUPER_ADMIN.sql`.** Until then nobody can use the switch or change roles.
3. **Public files stay reachable while OFF.** Photos already uploaded to public storage buckets can still be opened by their direct file address, because the buckets are public by design (see the security report). Lists of files and uploads are blocked.
4. **Sign-up through the Supabase API while OFF.** Someone could still create an account by calling Supabase's sign-up API directly while the site is OFF. That account can see no data until the site is ON.
5. **Admin password reset while OFF** must be done from the Supabase dashboard, because the reset pages are part of the closed website.
6. **Two audit entries per role change.** A role change shows up twice in the audit log (the old automatic entry and the new detailed one). This is harmless.
7. **The "Current settings" card is read-only.** It comes from Vercel environment variables.
8. **Backup.** The last verified complete backups are from 2 and 3 Dec. A fresh one must be taken before deploying (step 1 below).
9. **Open items from the 5 Dec security report** are not part of this work. They include the security headers, the login redirect fix and the profile role label.

## 12. Deployment steps (in this order)

1. **Take a fresh backup.** In Ubuntu (WSL) run the backup kit:
   - run `./lotus_full_backup.sh`;
   - then run `./lotus_backup_inspect.sh` on the new zip;
   - continue only if the restore test reports all tables matched.
2. **Run the pre-check.** In the Supabase SQL Editor, run `PRECHECK.sql` and note the counts.
3. **Run the migration.** In the SQL Editor, open `7-20261206000000_admin_panel.sql`, paste the whole file and click Run. It should finish with "Success. No rows returned".
4. **Check it.** Run:
   ```sql
   select count(*) from pg_policies where policyname = 'lotus: website on and account active';
   ```
   It should return 39 (the number of tables plus storage). Run `PRECHECK.sql` again: the counts must be unchanged.
5. **Make yourself Super Admin.** Open `MAKE_SUPER_ADMIN.sql`, put your admin login email in it and click Run. It must return 1 row with `super_admin`.
6. **Deploy the code.** Merge the pull request into `launch-prep`. Vercel builds a preview automatically; no new environment variables are needed.
7. **Test on the preview:**
   - sign in at `/admin/login`;
   - check that the Dashboard figures look right;
   - on Website Settings, turn the switch OFF, open the site in a private window and confirm you see the maintenance page;
   - turn the switch back ON.
8. **Go live.** Only after step 7 passes, promote to production as planned for launch.

**Rollback**

- **Website stuck OFF:** run `EMERGENCY_WEBSITE_ON.sql` in the SQL Editor.
- **Undo the code:** in Vercel go to Deployments, pick the previous deployment and choose "Promote / Instant Rollback".
- **Undo the database protections:** run `ROLLBACK_ADMIN_PANEL.sql`. It turns the site ON and removes the 39 rules. It deletes no data; the new column, table and functions stay and are harmless. Tested locally.
- **Full restore:** only if something is badly wrong, restore the backup from step 1 using `RESTORE_GUIDE.md`.
