# LOTUS
A Spiritual Social Community.

The website is the Next.js app in [`web/`](web/) (Next.js 15, React 19, Supabase).

- **Run locally:** `cd web && npm ci && npm run dev`, with `web/.env.local` filled in from [`web/.env.example`](web/.env.example).
- **Deploy (Vercel):** set Root Directory to `web` and add the environment variables from `web/.env.example`. See [`web/DEPLOYMENT.md`](web/DEPLOYMENT.md).
- **Database:** Supabase migrations are in [`web/supabase/migrations/`](web/supabase/migrations/).
- **Tests:** `cd web && npm test` (unit), `npm run test:db` (database, needs `LOTUS_TEST_PG_URL`).
