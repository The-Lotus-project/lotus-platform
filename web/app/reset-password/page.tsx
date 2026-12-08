'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import AuthShell, { Progress } from '@/components/AuthShell';
import { Field } from '@/components/Field';
import { ArrowRight, Lock } from '@/components/Icons';
import { createClient } from '@/utils/supabase/client';

/**
 * Step 2 of password recovery. The emailed link signs the member in through /auth/confirm
 * (a short recovery session), then they choose a new password here.
 */
export default function ResetPasswordPage() {
  const router = useRouter();
  const [ready, setReady] = useState<'checking' | 'ok' | 'expired'>('checking');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    createClient()
      .auth.getUser()
      .then(({ data }) => setReady(data.user ? 'ok' : 'expired'))
      .catch(() => setReady('expired'));
  }, []);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (password.length < 8) return setError('Use at least 8 characters.');
    if (password !== confirm) return setError('The two passwords do not match.');
    setBusy(true);
    setError('');
    const sb = createClient();
    const { error: err } = await sb.auth.updateUser({ password });
    if (err) {
      setBusy(false);
      return setError(
        /different from the old/i.test(err.message) ? 'Please choose a password you have not used before.' : 'Could not change your password. Please ask for a new link.',
      );
    }
    // Sign out everywhere so an old session (or whoever had the old password) is logged out.
    await sb.auth.signOut({ scope: 'global' });
    router.replace('/login?reset=done');
  };

  return (
    <AuthShell badge="Members" title="Choose a new password" subtitle="Then sign in with it" progress={<Progress left="Account recovery" right="New password" />}>
      {ready === 'expired' ? (
        <div className="form login-form">
          <p className="form-error" role="alert">
            This reset link has expired or was already used.
          </p>
          <Link href="/forgot-password" className="btn-primary">
            Send a new link <ArrowRight />
          </Link>
        </div>
      ) : (
        <form className="form login-form" onSubmit={onSubmit} noValidate>
          <Field icon={<Lock />} type="password" placeholder="New password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} disabled={ready !== 'ok'} />
          <Field icon={<Lock />} type="password" placeholder="Repeat new password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} disabled={ready !== 'ok'} />
          <p className="muted" style={{ fontSize: '1.4rem' }}>At least 8 characters.</p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn-primary" disabled={busy || ready !== 'ok'}>
            {busy ? 'Saving…' : 'Save new password'} <ArrowRight />
          </button>
        </form>
      )}
    </AuthShell>
  );
}
