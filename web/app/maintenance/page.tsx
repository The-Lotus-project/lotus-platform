import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { LotusMark } from '@/components/Icons';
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
export default async function MaintenancePage() {
  const supabase = createClient(await cookies());
  const { data } = await supabase.auth.getClaims();
  const signedIn = !!data?.claims;
  const result = await readGate(supabase, signedIn);
  const suspended = result.state !== 'error' && result.gate.suspended && !result.gate.isAdmin;

  // Opened directly while LOTUS is available: nothing to show here.
  if (result.state !== 'error' && (result.gate.online || result.gate.isAdmin) && !suspended) redirect('/');

  return (
    <main className="lotus-offline" data-lotus-offline>
      <section className="lotus-offline-card" aria-labelledby="offline-title">
        <LotusMark className="lotus-offline-logo" />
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
            <p>We are carrying out maintenance to make LOTUS better for everyone.</p>
            <p>Please check back soon. Thank you for your patience. Hare Krishna.</p>
          </>
        )}
      </section>
    </main>
  );
}
