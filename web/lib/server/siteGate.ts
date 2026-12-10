/**
 * Main Website Switch and account suspension: who may open which page.
 *
 * Used by the middleware on every request (pages, page data and /api routes)
 * and by the Admin Panel's server layout. The same state is enforced again in
 * the database (RESTRICTIVE policy "lotus: website on and account active"), so
 * skipping the website and calling Supabase directly does not get around it.
 *
 * Pure functions only (no Next.js or Supabase imports), so they can be unit tested
 * and run in the middleware.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

export type AdminRole = 'super_admin' | 'admin';

export interface SiteGate {
  online: boolean;
  signedIn: boolean;
  isAdmin: boolean;
  role: AdminRole | null;
  suspended: boolean;
}

/**
 * ok:      the database answered.
 * legacy:  the admin-panel migration is not installed yet; the website behaves as before
 *          (always ON, no suspensions) and admin status comes from admin_users.
 * error:   the database could not be asked. Members get the maintenance page (fail closed);
 *          /admin/login stays open.
 */
export type GateResult = { state: 'ok' | 'legacy'; gate: SiteGate } | { state: 'error' };

export type GateDecision =
  | { type: 'next' }
  | { type: 'redirect'; to: string }
  | { type: 'rewrite'; to: string; status: number }
  | { type: 'json'; status: number; body: { error: { kind: string; message: string } } };

/** Paths that never depend on the switch: the offline page itself, admin sign-in, email links, the cron job, the installable-app files. */
export function isAlwaysOpen(path: string): boolean {
  return (
    path === '/maintenance' ||
    path === '/admin/login' ||
    path === '/admin/access-denied' ||
    path === '/auth/confirm' ||
    path === '/manifest.webmanifest' ||
    path === '/sw.js' ||
    path === '/offline.html' ||
    path.startsWith('/api/cron/')
  );
}

export const isAdminPath = (path: string) => path === '/admin' || path.startsWith('/admin/');

/** Pages open without a session while the website is ON (unchanged from before the Admin Panel). */
export function isPublicPath(path: string): boolean {
  return (
    path === '/' ||
    path.startsWith('/login') ||
    path.startsWith('/signup') ||
    path.startsWith('/auth') ||
    path.startsWith('/lotus/') ||
    path === '/forgot-password' ||
    path === '/reset-password' ||
    path === '/terms' ||
    path === '/privacy' ||
    path === '/maintenance' ||
    // API routes check the session (or the cron secret) themselves and answer 401 in JSON.
    path.startsWith('/api/')
  );
}

const UNAVAILABLE = 'LOTUS is temporarily unavailable. Please try again later.';
const SUSPENDED = 'This account is suspended.';

/**
 * Decides what happens to one request.
 * `search` is the original query string (with "?"), kept when sending someone to a login page.
 */
export function decide(path: string, search: string, signedIn: boolean, result: GateResult): GateDecision {
  if (isAlwaysOpen(path)) return { type: 'next' };
  const back = encodeURIComponent(path + search);

  // Admin Panel: signed-in administrators only, whatever the switch says.
  if (isAdminPath(path)) {
    if (!signedIn) return { type: 'redirect', to: `/admin/login?next=${back}` };
    if (result.state === 'error') return { type: 'rewrite', to: '/maintenance', status: 503 };
    if (!result.gate.isAdmin) return { type: 'rewrite', to: '/admin/access-denied', status: 403 };
    return { type: 'next' };
  }

  const isApi = path.startsWith('/api/');
  const blocked = (reason: 'offline' | 'suspended'): GateDecision =>
    isApi
      ? {
          type: 'json',
          status: reason === 'offline' ? 503 : 403,
          body: { error: { kind: reason === 'offline' ? 'not_configured' : 'forbidden', message: reason === 'offline' ? UNAVAILABLE : SUSPENDED } },
        }
      : { type: 'rewrite', to: reason === 'offline' ? '/maintenance' : '/maintenance?reason=suspended', status: reason === 'offline' ? 503 : 403 };

  if (result.state === 'error') return blocked('offline');
  const g = result.gate;
  if (!g.isAdmin) {
    if (!g.online) return blocked('offline');
    if (g.suspended) return blocked('suspended');
  }

  // Website ON (or an administrator): the usual login requirement for member pages.
  if (!signedIn && !isPublicPath(path)) return { type: 'redirect', to: `/login?next=${back}` };
  return { type: 'next' };
}

const asRole = (v: unknown): AdminRole | null => (v === 'super_admin' || v === 'admin' ? v : null);

/** Asks the database for the current switch state and the caller's admin/suspension status. */
export async function readGate(sb: SupabaseClient, signedIn: boolean): Promise<GateResult> {
  try {
    const { data, error } = await sb.rpc('lotus_site_gate');
    if (!error && data && typeof data === 'object') {
      const d = data as Record<string, unknown>;
      return {
        state: 'ok',
        gate: {
          online: d.online !== false,
          signedIn: d.signedIn === true,
          isAdmin: d.isAdmin === true,
          role: asRole(d.role),
          suspended: d.suspended === true,
        },
      };
    }
    const notInstalled = !!error && (error.code === 'PGRST202' || error.code === '42883' || /could not find the function|does not exist/i.test(error.message));
    if (!notInstalled) return { state: 'error' };
    // Before the migration: always ON; admin status from the member's own admin_users row.
    let isAdmin = false;
    if (signedIn) {
      const admin = await sb.from('admin_users').select('user_id').limit(1).maybeSingle();
      if (admin.error) return { state: 'error' };
      isAdmin = !!admin.data;
    }
    return { state: 'legacy', gate: { online: true, signedIn, isAdmin, role: isAdmin ? 'admin' : null, suspended: false } };
  } catch {
    return { state: 'error' };
  }
}
