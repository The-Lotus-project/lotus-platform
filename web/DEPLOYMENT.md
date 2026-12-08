# LOTUS deployment guide

Nothing here has been run against your real Supabase project or host. Follow the steps in order. Every SQL file runs in a single transaction: if a statement fails, nothing in that file is changed.

## 1. Supabase database

All SQL is in `supabase/migrations/`. Run the files in the Supabase SQL editor (paste the whole file, click Run), or use `supabase db push` if you use the Supabase CLI.

**Back up first** on an existing project: Supabase → Database → Backups.

### Path A: a new, empty Supabase project

| # | File | What it does |
|---|---|---|
| 1 | `20261130000000_base_schema.sql` | Base tables: profiles, private profile details, posts, reactions, comments, shares, stories, Soulmates, events, communities, marketplace categories, announcements, skills, certificates, courses, badges, notifications, feedback, daily activity. Also the sign-up trigger. |
| 2 | `20261201000000_creator_applications.sql` | Admins, Content Creator applications, and creator-only posting |
| 3 | `20261202000000_frontend_features.sql` | Communities detail, marketplace, reels, messaging, and two storage buckets |
| 4 | `20261202500000_existing_project_compat.sql` | Adds the Stories and Feedback tables if your project doesn't have them (the original schema has neither), and an empty default for announcement pictures. Does nothing on a project that already has them. |
| 5 | `20261203000000_backend_core.sql` | Security, RLS, validation, rate limits, moderation, reports, audit, notifications, RSVPs, blocks, settings, and the remaining storage buckets |
| 6 | `20261204000000_final_integration.sql` | Admin → Members (member list for administrators) |
| 7 | `20261205000000_backfill_member_profiles.sql` | Creates the missing profile for anyone who signed up before file 1 ran (otherwise they cannot open /feed). Safe to re-run. |

### Path B: your existing LOTUS Supabase project

Your project already has the original schema (`feed_profile_schema.sql`). **Skip file 1.** If you run it by mistake, it stops at once with "LOTUS base schema is already installed" and changes nothing.

Run files 2 to 7, **in order, only the ones you haven't run yet** (files 4 and 7 are always safe to run). All six are safe to run again: they use `if not exists`, they drop no table, column or row, and new checks apply only to new or changed rows.

If `file_1_done` below is `false`, your project does **not** have the original schema: use Path A (files 1 to 7, in order).

Not sure which ones already ran? Run this in the SQL editor:

```sql
select
  to_regclass('public.profiles')             is not null as file_1_done,
  to_regclass('public.creator_applications') is not null as file_2_done,
  to_regclass('public.market_listings')      is not null as file_3_done,
  to_regclass('public.stories') is not null and to_regclass('public.feedback') is not null as file_4_done,
  to_regclass('public.content_reports')      is not null as file_5_done,
  to_regprocedure('public.admin_list_members(text,int,int)') is not null as file_6_done;
```

Running a file that is already done again is harmless.

### Both paths were tested

The database tests build a scratch database three ways (Path A from file 1; Path B from a stand-in for the original schema; and Path B from the real production schema exported on 2 Dec 2026, `supabase/tests/fixtures/02_production_schema.sql`), then check every security rule as real member roles. See [FINAL_REPORT.md](FINAL_REPORT.md).

## 2. Storage

Files 3 and 4 create or update the buckets and their policies, so there is nothing to click. Check under Storage that these exist:

| Bucket | Public | Limit |
|---|---|---|
| avatars | yes | 5 MB |
| covers, post-images, stories, certificates, market-images | yes | 8 MB |
| reels | yes | 50 MB |
| message-attachments | **no** (private, signed URLs) | 8 MB |

Optional: to accept media URLs only from your own project, run:

```sql
insert into public.app_settings (key, value) values ('storage_host', '<your-project-ref>.supabase.co')
on conflict (key) do update set value = excluded.value;
```

## 3. Authentication settings (Supabase → Authentication)

1. **URL Configuration**
   - Site URL: your live address, for example `https://lotus.example.org`
   - Redirect URLs: add `https://<your-domain>/auth/confirm` and, for local testing, `http://localhost:3000/auth/confirm`. Vercel preview deployments need `https://*-<your-team>.vercel.app/auth/confirm`.
2. **Providers → Email**: keep "Confirm email" on. Sign-up sends the confirmation link to `/auth/confirm?next=/feed`, and "Forgot password?" sends the reset link to `/auth/confirm?next=/reset-password`. The default Supabase email templates work as they are.
3. **SMTP**: Supabase's built-in email is limited to a few messages an hour. For production, set your own SMTP (Authentication → Emails → SMTP settings).
4. **Social sign-in (optional)**: to make the Google or Facebook buttons work, switch the provider on under Providers, using the client ID and secret from Google Cloud or Meta. Then set `NEXT_PUBLIC_AUTH_PROVIDERS=google,facebook`, listing only the ones you switched on. Until a provider is switched on, its button tells members that it isn't available yet. **Instagram** isn't a Supabase sign-in provider, so its button always shows that message.

## 4. First administrator

Make yourself an admin after you have signed up and confirmed your email. Admins can only be added in the SQL editor. No one can make themselves an admin from the app.

```sql
insert into public.admin_users (user_id)
select id from auth.users where email = 'you@example.com'
on conflict do nothing;
```

Then reload the site. **Admin Dashboard** appears in the left menu. It has these sections:

- **Creator Applications**
- **Members**: search, verify, and award courses and badges
- **Reports**
- **Announcements**: fills the Ad / Announcement slot on the right rail
- **Feedback**
- **Audit log**

Add marketplace categories, communities and events from the app as an admin, or with SQL.

## 5. Environment variables

See `.env.example` for the full list. Set the variables in your host (for Vercel: Project → Settings → Environment Variables).

| Name | Required | Secret? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | yes | no |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | yes | no (publishable/anon key) |
| `SUPABASE_SERVICE_ROLE_KEY` | for account deletion and cleanup | **yes, server only** |
| `CRON_SECRET` | for the cleanup job | **yes**, 16+ characters |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | for the CAPTCHA (Cloudflare Turnstile site key) | no (public). The **secret** key goes only in Supabase → Authentication → Attack Protection |
| `NEXT_PUBLIC_AUTH_PROVIDERS` | optional | no |
| `ANTHROPIC_API_KEY`, `LOTUS_AI_MODEL` | optional (Lotus AI) | key is **secret** |

## 6. Build and deploy (Vercel)

1. Put this folder in a Git repository (it already has `.gitignore`), and push it to GitHub.
2. In Vercel, use **Add New → Project**, import the repository, and leave the framework as **Next.js** with the root at this folder.
3. Add the environment variables, then deploy.
4. The cleanup job in `vercel.json` runs once a day at 03:17 UTC. Hobby plans allow daily crons only; on Pro you can change it to hourly (`17 * * * *`).
5. Add your domain under Project → Settings → Domains, then update the Supabase Site URL and Redirect URLs to match.

To check a build locally, run `npm ci && npm run build && npm start`.

## 7. Production checklist

- [ ] Backup taken (existing project)
- [ ] SQL files run in order (Path A or B), with no errors
- [ ] Storage buckets present
- [ ] Site URL and Redirect URLs set; custom SMTP set
- [ ] Your admin row added; Admin Dashboard visible
- [ ] Environment variables set in the host; `SUPABASE_SERVICE_ROLE_KEY` is **not** prefixed `NEXT_PUBLIC_`
- [ ] **Terms & Privacy placeholders filled in.** In `content/terms.ts` and `app/terms/page.tsx`, replace `[Insert Date]`, `[Insert Support Email]`, `[Insert Privacy Email]`, `[Insert Official Website URL]` and `[TO BE UPDATED]`. The legal text is yours, so LOTUS doesn't invent these.
- [ ] Smoke test on the live site:
  1. Sign up and confirm the email.
  2. Log in, then log out.
  3. Use Forgot password and Reset.
  4. Make a post with a photo, then add a comment, a reaction and a share.
  5. Edit the profile header and Basic Info, then upload an avatar and a cover photo.
  6. Send a Soulmate request and accept it.
  7. Send a message with an image.
  8. Check notifications.
  9. As a creator: apply, then approve as admin, then post.
  10. As admin: verify a member, award a badge, and resolve a report.
  11. Delete a test account in Settings.
- [ ] Only after all of this: publish or announce the site.

## Rollback

Every migration is additive. To roll back the app, redeploy the previous build. The new database objects can stay, because the older app ignores them. For the steps to remove each file's objects, see the Rollback section of BACKEND.md. File 5 only adds `admin_list_members`, which `drop function public.admin_list_members(text, int, int);` removes.
