'use client';

import { useState } from 'react';
import { getSupabase } from '@/lib/supabase/client';

export default function SignOutButton() {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="lotus-offline-btn"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await getSupabase().auth.signOut().catch(() => undefined);
        window.location.assign('/login');
      }}
    >
      {busy ? 'Signing out…' : 'Sign out'}
    </button>
  );
}
