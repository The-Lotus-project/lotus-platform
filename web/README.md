# LOTUS — Spiritual Social Community

CONNECT → LEARN → PRACTICE → GROW

One Next.js 15 (App Router) + TypeScript + Supabase project: the original landing, login and sign-up screens, the Newsfeed and Profile, the whole member website, the Content Creator approval system and the backend, all in this folder.

| Document | What's in it |
|---|---|
| [DEPLOYMENT.md](DEPLOYMENT.md) | **Start here.** Supabase setup (new or existing project), SQL order, storage, auth settings, first admin, environment variables, deploy and the production checklist |
| [FINAL_REPORT.md](FINAL_REPORT.md) | What was integrated, what changed in this final stage, test results, known limitations |
| [BACKEND.md](BACKEND.md) | Security rules, RLS, RPCs, server routes, error contract, database tests |
| [FRONTEND.md](FRONTEND.md) | Routes, layout and responsive behaviour |
| [CREATOR_APPLICATIONS.md](CREATOR_APPLICATIONS.md) | Content Creator application and approval workflow |
| [.env.example](.env.example) | Every environment variable, with what it does |

## Run it locally

```bash
npm ci
cp .env.example .env.local     # fill in the two NEXT_PUBLIC_SUPABASE_* values at least
npm run dev                    # http://localhost:3000
```

## Checks

```bash
npm run typecheck
npm run lint
npm run test:unit
LOTUS_TEST_PG_URL=postgres://postgres:postgres@localhost:5432/postgres npm run test:db   # local/throwaway Postgres only
npm run build                  # needs NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY set
```

## Where things are

| Folder | Contents |
|---|---|
| `app/` | Routes. Public: `/`, `/login`, `/signup/*`, `/forgot-password`, `/reset-password`, `/terms`, `/privacy`, `/auth/confirm`. Members (in `app/(app)`): feed, profile, groups (Communities), reels, marketplace, notifications, messenger, vedic-calendar, daily-activity, feedback, lotus-ai, donate, settings, lotus-vr, admin, creator. Server routes in `app/api`. |
| `components/` | Auth screens' shared pieces, the app shell (header, sidebar, right rail), posts, creator, shared UI states |
| `modules/` | One folder per feature screen |
| `lib/lotus/` | The data layer: `api.ts` (interface), `supabaseApi.ts` (Supabase implementation), types, validation, errors |
| `lib/server/` | Server-only code (service-role client, account deletion, cleanup) |
| `utils/supabase/` | Supabase browser/server clients and the session middleware |
| `supabase/migrations/` | All SQL, run in file-name order (see DEPLOYMENT.md) |
| `tests/` | Unit tests and database (RLS) tests |
| `content/` | Terms & Privacy and community rules text |
