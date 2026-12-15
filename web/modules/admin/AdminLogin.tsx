'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { CAPTCHA_MESSAGES, isCaptchaError, useCaptcha } from '@/components/Captcha';
import ui from '@/components/ui/ui.module.css';
import { unlockAdminPanel } from '@/lib/adminLock';
import { getSupabase } from '@/lib/supabase/client';
import { LotusAdminMark, ThemeToggle } from './AdminShell';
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
  const captcha = useCaptcha({ theme: 'auto' });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!captcha.ready) return setError(CAPTCHA_MESSAGES.required);
    setBusy(true);
    setError(null);
    const sb = getSupabase();
    try {
      const { error: signInError } = await sb.auth.signInWithPassword({ email: email.trim(), password, options: { captchaToken: captcha.token } });
      captcha.reset();
      if (signInError) {
        setError(isCaptchaError(signInError.message) ? CAPTCHA_MESSAGES.failed : /confirm/i.test(signInError.message) ? 'Please confirm your email address first.' : 'The email or password is not correct.');
        return;
      }
      const { data: uid } = await sb.auth.getUser();
      const admin = uid.user ? await sb.from('admin_users').select('user_id').eq('user_id', uid.user.id).maybeSingle() : null;
      if (!admin?.data) {
        await sb.auth.signOut().catch(() => undefined);
        setError('This account is not a LOTUS administrator.');
        return;
      }
      unlockAdminPanel();
      // Without a ?next=, open the start page chosen in My Admin Profile (Dashboard preferences).
      // (Before migration file 9 the prefs column does not exist: then this is simply empty.)
      const prefs = await sb.from('admin_users').select('prefs').eq('user_id', uid.user!.id).maybeSingle();
      const start = (prefs.data as { prefs?: { dashboardStart?: string } } | null)?.prefs?.dashboardStart;
      router.replace(safeAdminNext(params.get('next') ?? (start ? `/admin${start === 'dashboard' ? '' : `/${start}`}` : null)));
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
          <LotusAdminMark />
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
          {captcha.widget}
          {(error || captcha.message) && (
            <p className={panel.error} role="alert">
              {error || captcha.message}
            </p>
          )}
          <button type="submit" className={`${ui.btn} ${panel.full}`} disabled={busy || !email.trim() || !password || !captcha.ready}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </main>
    </div>
  );
}
