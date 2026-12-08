'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import AuthShell, { Progress } from '@/components/AuthShell';
import { CAPTCHA_MESSAGES, isCaptchaError, useCaptcha } from '@/components/Captcha';
import { Field } from '@/components/Field';
import { ArrowRight, Mail } from '@/components/Icons';
import { createClient } from '@/utils/supabase/client';

export default function ForgotPasswordPage() {
  return (
    <Suspense>
      <ForgotForm />
    </Suspense>
  );
}

/** Step 1 of password recovery: email a reset link. The link lands on /auth/confirm, then /reset-password. */
function ForgotForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState(params.get('email') ?? '');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const captcha = useCaptcha();

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const value = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return setError('Please enter a valid email address.');
    if (!captcha.ready) return setError(CAPTCHA_MESSAGES.required);
    setBusy(true);
    setError('');
    const { error: err } = await createClient().auth.resetPasswordForEmail(value, {
      redirectTo: `${window.location.origin}/auth/confirm?next=/reset-password`,
      captchaToken: captcha.token,
    });
    setBusy(false);
    captcha.reset();
    if (err) {
      if (isCaptchaError(err.message)) return setError(CAPTCHA_MESSAGES.failed);
      // Rate limits are the one error worth showing; anything else gets the same answer as success,
      // so this page never reveals whether an email address has an account.
      if (/rate|too many|seconds/i.test(err.message)) return setError('Please wait a minute before asking for another link.');
      if (err.message === 'Failed to fetch') return setError('Could not reach LOTUS. Check your internet connection and try again.');
    }
    setSent(true);
  };

  return (
    <AuthShell badge="Members" title="Forgot password?" subtitle="We'll email you a link to choose a new one" progress={<Progress left="Account recovery" right="Secure link" />}>
      <form className="form login-form" onSubmit={onSubmit} noValidate>
        <Field icon={<Mail />} type="email" placeholder="Email address" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} disabled={sent} />
        {!sent && captcha.widget}
        {(error || (!sent && captcha.message) || sent) && (
          <p className="form-error" role={error || !sent ? 'alert' : 'status'} style={error || !sent ? undefined : { color: '#2e7d32' }}>
            {error ||
              (!sent && captcha.message) || 'If an account uses this email, a reset link is on its way. Open it on this device. It works for one hour.'}
          </p>
        )}
        <div className="row-between">
          <Link href="/login" className="strong-link">
            Back to login
          </Link>
          <span className="muted">
            New here?{' '}
            <Link href="/signup" className="orange-link">
              Sign up
            </Link>
          </span>
        </div>
        <button type="submit" className="btn-primary" disabled={busy || sent || !captcha.ready}>
          {busy ? 'Sending…' : sent ? 'Link sent' : 'Send reset link'} <ArrowRight />
        </button>
      </form>
    </AuthShell>
  );
}
