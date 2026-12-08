# LOTUS website frontend (Dec 2026)

This builds on the Content Creator applications version. Nothing from it was removed.

## How to apply

1. Copy the `web` folder from the zip over your project (or replace the project with it).
2. Run `npm install`. This adds one package, `@anthropic-ai/sdk`, which Lotus AI uses.
3. In the Supabase SQL editor, run `supabase/migrations/20261202000000_frontend_features.sql`.
   Run it **after** `20261201000000_creator_applications.sql`.
   - It only adds things: columns, tables, policies, functions and two storage buckets.
   - It drops nothing and deletes no data. It is safe to run twice.
   - Until it has been run, the new pages show "X is not set up yet" instead of failing.
4. Optionally, set the environment variables below.
5. Run `npm run build` and deploy.

## Environment variables (names only)

| Name | Needed? | What it does |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Already set | Unchanged |
| `ANTHROPIC_API_KEY` | Optional, server only | Turns Lotus AI on. Without it, the page says Lotus AI is not available yet. |
| `LOTUS_AI_MODEL` | Optional | Overrides the Lotus AI model. The default is `claude-opus-5-5`. |
| `NEXT_PUBLIC_DONATION_URL` | Optional | The https page of your approved donation provider (Razorpay, Stripe, PayPal and so on). Without it, the Donate page explains that donations are not open yet. LOTUS never collects card details. |

## Routes

| Route | What it is |
|---|---|
| `/feed` | Newsfeed with a Stories strip (create, view and delete your own stories) |
| `/profile`, `/profile/[username]` | Profile. "Message" now opens Messenger. |
| `/groups`, `/groups/[id]` | Communities: list, join or leave, detail, member posts. Admins can create, edit and delete. |
| `/reels` | Short videos: tap to play (no autoplay), mute, like, share and delete your own. Uploading follows the same creator approval as posts. |
| `/marketplace`, `/marketplace/[id]` | Browse, search, sort and filter by category. Saved and My listings. Members can post listings, edit their own, mark them sold, and message the seller. |
| `/notifications` | All notifications, read and unread, with mark-as-read |
| `/messenger` | One-to-one chat with image attachments. It refreshes every 5 seconds while open. |
| `/vedic-calendar` | Month view (IST) plus an Upcoming list, with event details. Admins can add, edit and delete events. |
| `/daily-activity` | Today's chant, read and seva progress, streak, a 30-day chart and history |
| `/feedback` | Feedback form, using the existing feedback table |
| `/lotus-ai` | Chat assistant. It is on only when `ANTHROPIC_API_KEY` is set. Members must be signed in, and each member is limited to 20 requests per 10 minutes. |
| `/donate` | Sends members to the approved provider, or says donations are not open yet |
| `/settings` | Edit profile, change email, change password, creator status, sign out of this device or everywhere, and legal links |
| `/lotus-vr` | Says honestly that VR is not available yet |
| `/admin`, `/creator/*` | Unchanged |
| `/api/lotus-ai` | Server route for Lotus AI. GET returns whether it is enabled; POST sends a chat. |

The old `app/(app)/[section]` placeholder route was removed, because every section now has a real page.

## Layout

- **Header:** logo; the Feeds, Communities, Reels and Marketplace tabs; search; create (+); notifications and Messenger with unread badges.
- **Left sidebar:** the menu items from the screenshots and Daily Activity.
- **Right rail:** always keeps four slots: Upcoming Events, Community, Marketplace and Ad / Announcement. Each slot has its own loading, empty and error-with-retry state, so it never disappears.
- **Responsive breakpoints:**
  - At 1440px and below, search folds into an icon.
  - At 1180px and below, the rail moves under the main column.
  - At 900px and below, the sidebar becomes a drawer and a bottom tab bar appears.
- **Reduced motion:** turns off story auto-advance and animations.

## Files changed

- **New:**
  - `app/(app)/{groups,reels,marketplace,notifications,messenger,vedic-calendar,feedback,lotus-ai,donate,settings,lotus-vr,daily-activity}/…`
  - `app/api/lotus-ai/route.ts`
  - `components/ui/*`
  - `components/app/nav.ts`
  - `modules/{calendar,communities,daily,feedback,info,lotus-ai,marketplace,messenger,notifications,reels,settings}/*`
  - `modules/feed/Stories.tsx` and `stories.module.css`
  - `supabase/migrations/20261202000000_frontend_features.sql`
- **Changed:**
  - `app/(app)/app.css`
  - `components/app/{AppIcons,AppShell,DailyActivity,RightRail,SessionProvider,Sidebar,TopBar}.tsx` and `shell.module.css`
  - `lib/lotus/{api,supabaseApi,types}.ts`
  - `modules/feed/FeedView.tsx` and `feed.module.css`
  - `modules/profile/ProfileHeader.tsx`
  - `package.json` and `package-lock.json`
- **Removed:** `app/(app)/[section]/`

## What the migration adds

- **communities:**
  - Adds the columns `description`, `created_by` and `created_at`.
  - Everyone can read. Only admins can write.
  - Adds membership policies and a new `community_posts` table, which only members can post to.
- **events:** adds `description`, `location` and `category`, and lets admins write.
- **Marketplace:**
  - `market_listings` can be written only by its seller.
  - `market_saved` rows are private to each member.
- **Reels:** `reels`, where uploading requires creator approval, and `reel_likes`.
- **Messenger:**
  - Tables `conversations`, `conversation_members` and `messages`.
  - Functions `start_direct_conversation`, `mark_conversation_read` and `messenger_unread_count`.
  - Only the people in a conversation can read it.
- **notifications:** members can mark their own notifications as read.
- **Storage:** buckets `reels` (video, 50 MB) and `market-images` (8 MB). Members can upload only to their own folder.

## Test results

- `npx tsc --noEmit`: clean.
- `npm run build`: succeeds, and every route compiles.
- **Lint was not run.** ESLint is not installed in the project: `eslint.config.mjs` expects `eslint-config-next`, which is not in package.json.
- **Migration:** applied twice to a local Postgres 16 with stand-ins for the existing tables. Spot checks confirmed that RLS blocks writes by non-owners and non-members.
- **Browser checks:**
  - Every page was loaded against a fake Supabase server at 1494px wide. The main pages were also checked at 1024px and 390px.
  - No console errors and no sideways scrolling were found.
  - With no data at all, the right rail still shows all four slots with their empty states.
  - Feed and Profile were compared with the two screenshots.
- **Not tested:**
  - A real Supabase project.
  - Real uploads to storage.
  - A live Lotus AI call, because no API key was used.
  - Real donation providers.

## Assumptions and known limitations

- **Who can create what:**
  - Any signed-in member can post marketplace listings.
  - Only admins create communities and calendar events.
  - Reels follow the same creator approval as posts.
- **Not built:** notification and privacy preference toggles, because there is no backend to enforce them yet.
- **Lotus AI rate limit:** kept in memory, so it resets when the server restarts and counts per server instance.
- **Messenger:** refreshes every 5 seconds instead of using realtime.
- **Existing styles left unchanged:**
  - On phones, post images are still cropped by the existing post card style.
  - The profile tabs scroll sideways on narrow screens.
- **Ordering:** Communities and listing categories keep whatever ID type your existing tables use. `market_listings.category_id` is stored as text without a foreign key, for the same reason.

## Manual checks after deploying

1. Open `/feed`. Check that the header tabs, sidebar and the four right-rail slots match the screenshot, and add a story.
2. As an admin, create a community at `/groups`. As a member, join it and post.
3. At `/marketplace`, post a listing with a photo. Save it from another account, then press "Message seller" and reply in `/messenger`.
4. As an admin, add an event in `/vedic-calendar`. Check that it appears in the right rail.
5. Set `ANTHROPIC_API_KEY` and ask Lotus AI a question. Remove the key and check that the page says the assistant is unavailable.
6. Set `NEXT_PUBLIC_DONATION_URL` and check that Donate opens the provider in a new tab.
7. Make the browser narrow, and check the drawer menu and the bottom tab bar.
