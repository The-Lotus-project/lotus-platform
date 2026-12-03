# LOTUS backend (Prompt 3)

This builds on the frontend version (`FRONTEND.md`) and the Content Creator applications version (`CREATOR_APPLICATIONS.md`). Nothing from them was removed, and their SQL migrations are unchanged.

## Apply it

1. Unzip over your project, or replace the `web` folder with the one in the zip.
2. Run `npm install`. This adds dev tools only: eslint, vitest and pg.
3. In Supabase, run the migrations in this order. Use the SQL editor, or run `supabase db push` if you use the CLI.
   1. Your base schema (`feed_profile_schema.sql`), as before
   2. `supabase/migrations/20261201000000_creator_applications.sql`
   3. `supabase/migrations/20261202000000_frontend_features.sql`
   4. **`supabase/migrations/20261203000000_backend_core.sql` (new)**

   The new file runs in a single transaction, and it is safe to run again.
4. Set the environment variables listed below in Vercel (or wherever you host), then run `npm run build` and deploy.
5. Optional: to switch on the cleanup job, set `CRON_SECRET`. `vercel.json` schedules `/api/cron/cleanup` once a day at 03:17 UTC (Vercel Hobby allows daily crons only; on Pro you can make it hourly with `17 * * * *`).

## Environment variables (names only)

| Name | Where | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | browser + server | Supabase project URL (already used) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | browser + server | Publishable/anon key (already used) |
| `SUPABASE_SERVICE_ROLE_KEY` | **server only** | Used only by `lib/server/supabaseAdmin.ts` for account deletion and the cleanup job. Never give it a `NEXT_PUBLIC_` name. If it is missing, those two routes answer 501 "not set up". |
| `CRON_SECRET` | server only | 16 characters or more. The cleanup route requires `Authorization: Bearer <CRON_SECRET>`, which Vercel Cron sends automatically. |
| `ANTHROPIC_API_KEY`, `LOTUS_AI_MODEL`, `NEXT_PUBLIC_DONATION_URL` | unchanged | Same as in `FRONTEND.md` |

The build was checked: neither `SUPABASE_SERVICE_ROLE_KEY` nor `CRON_SECRET` appears anywhere in the browser bundle (`.next/static`).

## What the backend now enforces (in the database, not just the UI)

Every LOTUS table has RLS. The migration adds its own policies. It also adds **restrictive** policies that are AND-ed with any policies you already have, so an older permissive policy can't open a hole. Anonymous visitors can't read any LOTUS table.

| Area | Rules |
|---|---|
| Profiles | Present Address (`location`) is public by design. Email, and any phone or birth-date columns, live in owner-only `profile_private` and are synced from `auth.users`. The server validates username format, length limits, http/https websites and marital status. Avatar and cover must be your own uploads. Only admins can set "verified". |
| Soulmates | Soulmates are the `friendships` table. There is no follow system and nothing treats the two as the same. The rules: no self-requests, no reverse duplicates, only the addressee can accept, 50 requests a day. Pending requests are visible only to the two members. Blocking removes the friendship. |
| Blocks | `user_blocks`. Blocked members can't message each other, start a conversation, or see each other's stories. |
| Posts | Audience can be `public`, `friends` or `only_me`. Author can't be changed. Limits: 5,000 characters, 10 images (6 in the app), 20 posts an hour. Edits record `edited_at`. Moderators can hide a post, and only its author and admins then see it. Feed paging uses a stable (created_at, id) cursor. |
| Reactions / shares / Namaste | One reaction per member per post, changed atomically by `set_post_reaction`. One share per member per post (`record_post_share`). Counts come from `post_feed`, which now uses `security_invoker`, so it respects RLS. |
| Comments | One level of replies. Authors can edit. Delete is allowed for the author, the post owner or an admin. 30 comments per 5 minutes. Hidden comments aren't counted. |
| Stories | Expire 24 hours after posting; the server sets the time and the client can't change it. 20 a day. `story_views` records views, and only the story's owner can see who viewed. Expired stories are purged by the cleanup job. |
| Communities | Roles are member, moderator and admin. The creator becomes admin. Members can join only as plain members. Roles are set with `set_community_role`. Moderators can hide or delete discussions. Discussions are limited to 20 per 10 minutes. |
| Events | `timezone` (default Asia/Kolkata), `ends_at`, and RSVPs (`going` / `interested`) through `set_event_rsvp` and `get_event_rsvp`. |
| Marketplace | Seller can't be changed. Limits: 20 listings a day, the category must exist, images must be your own. A listing hidden by a moderator can't be reactivated by the seller. |
| Announcements / ads | Admin-only writes. Placement, kind, pinned flag, start and end window, and https-only links. Members see only live items. `current_announcement(placement)` returns **null when there is nothing to show**. If the feature isn't installed, the app gets a `not_configured` error instead, so the right-rail slot stays visible either way. |
| Messages | Only conversation members can read or send. The sender is always you. 30 a minute. Attachments go in a **private** bucket at `<conversation>/<you>/<file>` and are shown through short-lived signed URLs. The "friends only" message setting is respected. Realtime updates use Supabase Realtime, with a 30-second poll as fallback. |
| Notifications | Owner-only. Members can only mark them read or delete them. They are created by the database for comments, reactions, shares and Soulmate requests, and each member's notification settings are respected. Realtime updates the badge count. |
| Settings | `user_settings` holds notification switches and who can message you. |
| Account deletion | `POST /api/account/delete` with `{ "confirm": "DELETE" }`. It must be same-origin and uses the signed-in session; it never takes an id from the request. It removes the member's storage folders, then deletes the auth user, and their data is removed by cascade. |
| Moderation | `content_reports`: anyone can report, and the database stores a snapshot of the reported content. Admins use `resolve_report`, which notifies the reporter, and `moderate_content` to hide, restore or delete. Every admin action is written to `admin_audit_log`. |
| Daily activity, skills, certificates, feedback | Private to the owner, plus admins for feedback. Feedback is limited to 10 a day. Courses and badges are written by admins only. |
| Rate limits | They raise error code `PT429`, which the app shows as "You are doing that too often." |

### Storage buckets (created or updated by the migration)

| Bucket | Public | Max | Types |
|---|---|---|---|
| avatars | yes | 5 MB | jpg, png, webp, gif |
| covers, post-images, stories, certificates, market-images | yes | 8 MB | jpg, png, webp (and gif where it makes sense) |
| reels | yes | 50 MB | mp4, webm, mov |
| message-attachments | **no** | 8 MB | jpg, png, webp, gif |

Uploads must go into your own folder (`<your id>/...`). The file extension is taken from the content type and has to match it. A database row can only point to a file that really exists in your own folder. Optionally, to pin media URLs to your project host, run `insert into public.app_settings(key, value) values ('storage_host', '<your-project>.supabase.co');`.

### RPCs callable by members

`set_post_reaction`, `record_post_share`, `set_event_rsvp`, `get_event_rsvp`, `current_announcement`, `start_direct_conversation`, `are_friends`, `is_blocked_between`, and `set_community_role` (community admins).

Admin only: `moderate_content`, `resolve_report`, `set_profile_verified`.

Server only (service role): `purge_expired_stories`, `list_orphaned_media`.

### Server routes

| Route | Auth |
|---|---|
| `POST /api/account/delete` | Signed-in session and same-origin |
| `GET` or `POST /api/cron/cleanup` | `Bearer CRON_SECRET`. Purges expired stories and their files, and removes orphaned media older than one day. |

API routes now answer `401` in JSON themselves; the login redirect no longer applies to them.

## Errors and the frontend contract

Every data-layer failure is a `LotusError` with a `kind`: `unauthenticated`, `forbidden`, `not_found`, `validation`, `conflict`, `rate_limited`, `not_configured`, `network` or `server`. Its `message` is always safe to show. Raw database text is never shown, and "nothing here" is an empty array or `null`, never an error. The UI additions that come with it:

- report buttons on posts, comments, stories, reels, listings, community discussions, messages and profiles
- block/unblock
- audience picker and "Edited" label
- comment replies and editing
- story viewers
- event RSVP
- notification paging and delete
- message paging and realtime
- settings: preferences, blocked members, delete account
- admin panels: reports, announcements, feedback, audit log, verify

## Tests and checks (real results, run 2026-12-01)

| Command | Result |
|---|---|
| `npx tsc --noEmit` | passed, 0 errors |
| `npm run lint` | 0 errors, 27 warnings. The warnings are React Compiler hints from eslint-config-next 16, mostly in pre-existing screens, and were downgraded to warnings. |
| `npm run build` | Passed when the two `NEXT_PUBLIC_SUPABASE_*` variables are set. Without them, prerendering `/feed` stops with "URL and API key are required", the same as before this change. |
| `npm test` (with database) | **65 passed out of 65**: 22 unit tests and 43 database tests |

- **Unit tests** (`tests/unit`): error mapping, upload validation, links, search escaping, cursors, the account-deletion route and the cleanup route.
- **Database tests** (`tests/db/rls.test.ts`): these run the real migrations against Postgres as different members, and check both **allowed and denied** cases for every area above. They include running the migration twice, the anonymous lockout, privacy of email and phone, and messaging isolation.

To run them yourself, you need a local Postgres (`supabase start` works):

```
LOTUS_TEST_PG_URL=postgres://postgres@localhost:5432/postgres npm run test:db
npm run test:unit
```

The database tests create and drop their own scratch database. Point them only at a local or throwaway server, never production.

## Rollback

The migration is additive. It never drops a table or column and never deletes data, with two exceptions: blocking removes the friendship between the two members, and the cleanup job removes expired stories. To undo it, drop what it added:

- the new tables: `user_blocks`, `user_settings`, `story_views`, `event_rsvps`, `content_reports`, `admin_audit_log`, `app_settings`
- the new functions and triggers, all named `lotus_*`, `*_guard` or listed above
- the restrictive policies

Then re-run `20261202000000_frontend_features.sql` to restore its version of `post_feed` and `start_direct_conversation`. Restore the old app code from the previous zip. Back up first: Supabase → Database → Backups.

## Seed data

None for production. Make admins as before, by adding a row to `public.admin_users` in the SQL editor. Market categories, courses and badges are added by admins.

## Limitations and assumptions

- The base schema file isn't in the project, so table shapes were inferred from the app code. The migration checks before it changes anything (`if not exists`, `NOT VALID` checks, unique indexes only when there are no duplicates). If something doesn't match your schema, it raises a clear error and changes nothing.
- The database tests ran on plain Postgres with a Supabase stand-in, not on a live Supabase project. Realtime delivery and actual file uploads weren't tested live.
- If `profiles` had private columns (email, phone, birth date), members can now read only listed public columns. If you add a new public profile column later, also run `grant select (new_col) on public.profiles to authenticated;`.
- Only admins can create courses and badges.
