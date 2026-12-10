import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import LotusAdminIcon from '@/components/LotusAdminIcon';
import { readGate } from '@/lib/server/siteGate';
import { createClient } from '@/utils/supabase/server';
import SignOutButton from './SignOutButton';
import './maintenance.css';

export const metadata: Metadata = { title: 'LOTUS – Temporarily unavailable', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/**
 * Shown instead of every LOTUS page while the Main Website Switch is OFF
 * (and to suspended accounts). Says nothing about why or about administrators.
 */
/** The expected-back time, only while it is still in the future. */
function futureDate(iso: string): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) || d.getTime() <= Date.now() ? null : d;
}

export default async function MaintenancePage() {
  const supabase = createClient(await cookies());
  const { data } = await supabase.auth.getClaims();
  const signedIn = !!data?.claims;
  const result = await readGate(supabase, signedIn);
  const suspended = result.state !== 'error' && result.gate.suspended && !result.gate.isAdmin;

  // Opened directly while LOTUS is available: nothing to show here.
  if (result.state !== 'error' && (result.gate.online || result.gate.isAdmin) && !suspended) redirect('/');

  // The message and expected-back time set in Admin Panel > Main Switch & Maintenance.
  let notice = { message: '', expectedBack: '' };
  if (!suspended) {
    const { data: n } = await supabase.rpc('lotus_maintenance_notice');
    if (n && typeof n === 'object') notice = { message: String(n.message ?? ''), expectedBack: String(n.expectedBack ?? '') };
  }
  const back = futureDate(notice.expectedBack);

  return (
    <main className="lotus-offline" data-lotus-offline>
      <section className="lotus-offline-card" aria-labelledby="offline-title">
        <LotusAdminIcon className="lotus-offline-logo" size={192} />
        <p className="lotus-offline-wordmark">LOTUS</p>
        {suspended ? (
          <>
            <h1 id="offline-title">This account is suspended</h1>
            <p>Your LOTUS account has been suspended by the LOTUS team, so it cannot be used at the moment.</p>
            <p>If you think this is a mistake, please contact LOTUS support.</p>
            <SignOutButton />
          </>
        ) : (
          <>
            <h1 id="offline-title">LOTUS is temporarily unavailable</h1>
            <p>{notice.message || 'We are carrying out maintenance to make LOTUS better for everyone.'}</p>
            {back && (
              <p className="lotus-offline-back">
                Expected back: <time dateTime={back.toISOString()}>{back.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })} IST</time>
              </p>
            )}
            <p>Please check back soon. Thank you for your patience. Hare Krishna.</p>
          </>
        )}
      </section>
    </main>
  );
}
