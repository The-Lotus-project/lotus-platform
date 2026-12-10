import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import SystemView, { type SystemStatus } from '@/modules/admin/SystemView';

export const metadata: Metadata = { title: 'System & Infrastructure' };
export const dynamic = 'force-dynamic';

const set = (v: string | undefined) => !!v && v.trim().length > 0;

/** Runs one live check and measures how long it took. */
async function timed<T>(fn: () => PromiseLike<T>): Promise<[T, number]> {
  const t0 = performance.now();
  const r = await fn();
  return [r, Math.round(performance.now() - t0)];
}
const nowIso = () => new Date().toISOString();

/**
 * System & Infrastructure (section 10). Checked on the server at the moment the page
 * opens: live calls to Supabase (database and Auth), the Vercel deployment this page
 * runs on, and which settings exist. Secret values are never read into the page:
 * only whether each one is set.
 */
export default async function AdminSystemPage() {
  const supabase = createClient(await cookies());

  const [db, dbMs] = await timed(() => supabase.rpc('lotus_website_online'));
  const [auth, authMs] = await timed(() => supabase.auth.getUser());
  const [storage, storageMs] = await timed(() => supabase.storage.listBuckets());

  const cron = await supabase.from('app_settings').select('value, updated_at').eq('key', 'cron_cleanup_last_run').maybeSingle();
  let cronLast: SystemStatus['cronLast'] = null;
  try {
    if (cron.data?.value) cronLast = JSON.parse(cron.data.value);
  } catch {
    cronLast = null;
  }

  const env = process.env;
  const status: SystemStatus = {
    checkedAt: nowIso(),
    database: { ok: !db.error, ms: dbMs, error: db.error ? (db.error.code ?? 'error') : null },
    auth: { ok: !auth.error && !!auth.data.user, ms: authMs, error: auth.error ? auth.error.message : null },
    storage: { ok: !storage.error, ms: storageMs, error: storage.error ? storage.error.message : null },
    vercel: env.VERCEL
      ? {
          env: env.VERCEL_ENV ?? '',
          url: env.VERCEL_URL ?? '',
          branch: env.VERCEL_GIT_COMMIT_REF ?? '',
          commit: (env.VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 7),
          message: (env.VERCEL_GIT_COMMIT_MESSAGE ?? '').split('\n')[0].slice(0, 120),
          region: env.VERCEL_REGION ?? '',
        }
      : null,
    config: [
      { name: 'NEXT_PUBLIC_SUPABASE_URL', set: set(env.NEXT_PUBLIC_SUPABASE_URL), purpose: 'Supabase project address', required: true },
      { name: 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', set: set(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY), purpose: 'Supabase public key', required: true },
      { name: 'SUPABASE_SERVICE_ROLE_KEY', set: set(env.SUPABASE_SERVICE_ROLE_KEY), purpose: 'Account deletion and scheduled cleanup (server only)', required: true },
      { name: 'CRON_SECRET', set: set(env.CRON_SECRET), purpose: 'Protects the scheduled cleanup job', required: true },
      { name: 'NEXT_PUBLIC_TURNSTILE_SITE_KEY', set: set(env.NEXT_PUBLIC_TURNSTILE_SITE_KEY), purpose: 'CAPTCHA on login and sign-up', required: false },
      { name: 'ANTHROPIC_API_KEY', set: set(env.ANTHROPIC_API_KEY), purpose: 'Lotus AI page', required: false },
      { name: 'NEXT_PUBLIC_AUTH_PROVIDERS', set: set(env.NEXT_PUBLIC_AUTH_PROVIDERS), purpose: 'Social sign-in buttons', required: false },
    ],
    cronLast,
    cronUpdatedAt: cron.data?.updated_at ?? null,
  };

  return <SystemView status={status} />;
}
