'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import ui from '@/components/ui/ui.module.css';
import { getSupabase } from '@/lib/supabase/client';
import { LotusMarkGreen, ThemeToggle } from './AdminShell';
import panel from './panel.module.css';

/** Only Admin Panel pages are allowed as the place to return to after signing in. */
const safeAdminNext = (v: string | null) => (v && /^\/admin(\/[A-Za-z0-9\-/]*)?$/.test(v) && v !== '/admin/login' ? v : '/admin');

/**
 * Administrator sign-in (email and password, the same Supabase account as on LOTUS).
 * Works while the website is switched OFF. Accounts that are not administrators are
 * signed straight out again; the server and database check admin rights on every request anyway.
 */
export default function AdminLogin() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const sb = getSupabase();
    try {
      const { error: signInError } = await sb.auth.signInWithPassword({ email: email.trim(), password });
      if (signInError) {
        setError(/confirm/i.test(signInError.message) ? 'Please confirm your email address first.' : 'The email or password is not correct.');
        return;
      }
      const { data: uid } = await sb.auth.getUser();
      const admin = uid.user ? await sb.from('admin_users').select('user_id').eq('user_id', uid.user.id).maybeSingle() : null;
      if (!admin?.data) {
        await sb.auth.signOut().catch(() => undefined);
        setError('This account is not a LOTUS administrator.');
        return;
      }
      router.replace(safeAdminNext(params.get('next')));
      router.refresh();
    } catch {
      setError('Could not sign in. Please check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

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
        <h1>Administrator sign in</h1>
        <form onSubmit={submit} style={{ display: 'grid', gap: '1.4rem' }} noValidate>
          <label className={ui.field}>
            <span className={ui.label}>Email</span>
            <input className={ui.input} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className={ui.field}>
            <span className={ui.label}>Password</span>
            <input className={ui.input} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {error && (
            <p className={panel.error} role="alert">
              {error}
            </p>
          )}
          <button type="submit" className={`${ui.btn} ${panel.full}`} disabled={busy || !email.trim() || !password}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </main>
    </div>
  );
}
