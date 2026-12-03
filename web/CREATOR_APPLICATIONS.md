# Content Creator Application & Approval

Members must apply, and be approved by a LOTUS administrator, before they can publish posts.

## How to apply it

1. **Replace your code.** Copy the files from this zip over your `lotus-backup/web` folder (or unzip it somewhere and
   copy the changed files listed below). Nothing needs to be installed; `package.json` is unchanged.
2. **Run the database migration.** In Supabase, open **SQL Editor**, paste the whole of
   `supabase/migrations/20261201000000_creator_applications.sql` and click **Run**. It is safe to run twice.
   (If you use the Supabase CLI instead: `supabase db push`.)
3. **Make yourself an administrator.** In the SQL Editor run (with your own login email):

   ```sql
   insert into public.admin_users (user_id)
   select id from auth.users where email = 'you@example.com';
   ```

   Reload the app: **Admin Dashboard** now appears in the left menu, just above Settings.
4. **Optional – existing posters.** From now on only approved creators can post. If members already posted before this
   change and should keep posting without applying, run the commented block at the end of the migration (section 6).
5. `npm run dev` and test (below).

## What members see

- The **+** button in the top bar (and "Create a post" on an empty feed) now checks the member's status first:
  - **Approved creator or admin** → the normal Create post window, unchanged.
  - **No application yet** → the Content Creator Application form: the welcome message, five collapsible sections
    (all collapsed at first), the optional "Why do you want to become a LOTUS Content Creator?" box (500 characters),
    the accuracy confirmation and **Submit Application**.
  - **Pending / Under Review** → a status card (status, submitted date, chosen categories).
  - **Rejected** → the form again, pre-filled with the previous answers and showing the admin's reason.
- Full name, username and email are taken from the account (read-only). Country and State / City are pre-filled from
  Present Address when it is written like "City, State, Country".
- When an admin approves or rejects, the member gets an in-app notification in the bell
  ("LOTUS approved your Content Creator application…" / "…Reason: …").

## What admins see

`/admin` (Admin Dashboard → Creator Applications): tabs for Pending, Under Review, Approved, Rejected and All with counts;
each application shows the applicant, email, location, submission date and time, interests, categories, sources and
motivation. Actions: **Approve**, **Reject** (a reason is required and is sent to the member), **Mark Under Review**, and a
status menu to move it to any status. Non-admins who open `/admin` see "only available to LOTUS administrators".

## Security (enforced in the database, not just the screen)

| Rule | How |
| --- | --- |
| Members see only their own applications | RLS select policy `user_id = auth.uid()`; admins see all |
| Members create only their own, always as Pending | RLS insert policy + trigger that forces `pending` and copies name, username and email from the account |
| Email must be verified | Trigger rejects the insert if `auth.users.email_confirmed_at` is empty |
| Members cannot change status | `update`/`delete` revoked from members; status changes only via `review_creator_application()`, which checks `admin_users` |
| Admins cannot be self-granted | `admin_users` has no insert/update policy; add admins only from the SQL Editor |
| One open application at a time | Unique index on pending/under-review/approved per member; rejected members can apply again |
| Only allowed answers | Check constraints on every multi-select, all declarations, 500-character motivation |
| No posting before approval | RESTRICTIVE insert policy on `posts` using `can_publish_content()` (approved creator or admin) |

## Files

New:

- `supabase/migrations/20261201000000_creator_applications.sql`
- `components/creator/CreatorApplicationModal.tsx`, `CreateGate.tsx`, `creator.module.css`
- `modules/admin/AdminDashboard.tsx`, `admin.module.css`
- `app/(app)/admin/page.tsx`

Changed:

- `lib/lotus/types.ts` (option lists and types), `lib/lotus/api.ts`, `lib/lotus/supabaseApi.ts` (4 new calls; a clear
  message if posting is blocked)
- `components/app/SessionProvider.tsx` (loads creator/admin status)
- `components/app/TopBar.tsx`, `modules/feed/FeedView.tsx` (the + button opens `CreateGate`)
- `components/app/Sidebar.tsx` (Admin Dashboard item, admins only)
- `components/app/shell.module.css` (pop-up windows now fit phone screens; desktop unchanged)

## Test checklist

1. As a normal member: click **+** → form. Click Submit with nothing ticked → each missing section opens with a red message.
2. Fill it in and submit → "Thank you! Your application has been submitted." Click **+** again → status card.
3. As admin: open **Admin Dashboard** → the application is under Pending. Try Reject without a reason (blocked), then with
   a reason → member's bell shows the reason; member's **+** shows the form with the reason and previous answers.
4. Member re-applies; admin clicks **Approve** → member gets the approval notification and **+** now opens Create post.
5. In the SQL Editor, `insert into posts …` as a non-approved member is rejected by RLS.

## Notes

- The project uses CSS Modules, not Tailwind, so the new screens follow the existing CSS Module styles and colours.
- There was no admin dashboard in the project, so `/admin` is new and currently holds Creator Applications only.
- Stories are not gated (only posts). Tell me if stories should also require approval; it is one more policy.
- The notification insert assumes `notifications` has the columns the app already reads
  (`user_id, actor_id, text, post_id, read, created_at`). The migration makes `actor_id` nullable so system
  notifications show as "LOTUS".
