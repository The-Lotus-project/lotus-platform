'use client';

import Link from 'next/link';
import { useState } from 'react';
import ui from '@/components/ui/ui.module.css';
import { getSupabase } from '@/lib/supabase/client';
import { LotusMarkGreen, ThemeToggle } from './AdminShell';
import panel from './panel.module.css';

/** Shown when a signed-in account that is not an administrator opens /admin. */
export default function AccessDenied() {
  const [busy, setBusy] = useState(false);
  return (
    <div data-lotus-admin className={panel.authWrap}>
      <div className={panel.authTop}>
        <ThemeToggle />
      </div>
      <main className={panel.authCard}>
        <div className={panel.authBrand}>
          <LotusMarkGreen />
          <span>
            <b>LOTUS</b>
            <small>Admin Panel</small>
          </span>
        </div>
        <h1>Access denied</h1>
        <p>This area is only for LOTUS administrators. Your account does not have access.</p>
        <div className={ui.row} style={{ gap: '1rem', flexWrap: 'wrap' }}>
          <Link href="/feed" className={ui.btn}>
            Back to LOTUS
          </Link>
          <button
            type="button"
            className={ui.btnGhost}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await getSupabase().auth.signOut().catch(() => undefined);
              window.location.assign('/admin/login');
            }}
          >
            Sign in as an administrator
          </button>
        </div>
      </main>
    </div>
  );
}
