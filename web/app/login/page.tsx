'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import AuthShell, { Progress } from '@/components/AuthShell';
import { CAPTCHA_MESSAGES, isCaptchaError, useCaptcha } from '@/components/Captcha';
import { Field } from '@/components/Field';
import { ArrowRight, FacebookLogo, GoogleLogo, InstagramLogo, Lock, Mail } from '@/components/Icons';
import { createClient } from '@/utils/supabase/client';
import { startSocialSignIn, type SocialProvider } from '@/components/socialAuth';

/** Only allow redirects to pages on this site (e.g. /feed), never to another website. */
const safeNext = (value: string | null) => (value && value.startsWith('/') && !value.startsWith('//') ? value : '/feed');

export default function LoginPage() {
  // useSearchParams needs a Suspense boundary in the App Router.
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const checkEmail = params.get('check-email');
  const reset = params.get('reset') === 'done';
  const [email, setEmail] = useState(checkEmail ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const captcha = useCaptcha();

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!captcha.ready) return setError(CAPTCHA_MESSAGES.required);
    setBusy(true);
    setError('');
    const { error: signInError } = await createClient().auth.signInWithPassword({
      email: email.trim(),
      password,
      options: { captchaToken: captcha.token },
    });
    // A token works once, so get a fresh one after every attempt.
    captcha.reset();
    if (signInError) {
      setBusy(false);
      setError(
        isCaptchaError(signInError.message)
          ? CAPTCHA_MESSAGES.failed
          : signInError.message === 'Invalid login credentials'
          ? 'Wrong email or password.'
          : signInError.message === 'Email not confirmed'
            ? 'Please confirm your email first. Open the link we sent you.'
            : signInError.message === 'Failed to fetch'
              ? 'Could not reach LOTUS. Check your internet connection and try again.'
              : signInError.message,
      );
      return;
    }
    router.replace(safeNext(params.get('next')));
    router.refresh();
  };

  const social = async (p: SocialProvider) => {
    if (busy) return;
    setBusy(true);
    setError('');
    const msg = await startSocialSignIn(p, safeNext(params.get('next')));
    if (msg) {
      setError(msg);
      setBusy(false);
    }
  };

  return (
    <AuthShell
      badge="Members"
      title="Welcome Back!"
      subtitle="Login to continue your journey"
      progress={<Progress left="Secure login" right="Account access" />}
    >
      <form className="form login-form" onSubmit={onSubmit}>
        <Field
          icon={<Mail />}
          type="email"
          placeholder="Email address"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Field
          icon={<Lock />}
          type="password"
          placeholder="Password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />

        {captcha.widget}

        {(error || captcha.message || checkEmail || reset) && (
          <p className="form-error" role={error || captcha.message ? 'alert' : 'status'} style={error || captcha.message ? undefined : { color: '#2e7d32' }}>
            {error ||
              captcha.message ||
              (reset
                ? 'Your password was changed. Please sign in with your new password.'
                : 'Account created! Please open the link we emailed you, then sign in here.')}
          </p>
        )}

        <div className="row-between">
          <Link href={email.trim() ? `/forgot-password?email=${encodeURIComponent(email.trim())}` : '/forgot-password'} className="strong-link">
            Forgot password?
          </Link>
          <span className="muted">
            New here?{' '}
            <Link href="/signup" className="orange-link">
              Sign up
            </Link>
          </span>
        </div>

        <button type="submit" className="btn-primary" disabled={busy || !captcha.ready}>
          {busy ? 'Signing in…' : 'Sign in'} <ArrowRight />
        </button>
      </form>

      <div className="or or-social">
        <span>or sign in with</span>
      </div>

      <div className="socials">
        <button type="button" className="social" onClick={() => social('google')} disabled={busy}>
          <GoogleLogo /> Google
        </button>
        <button type="button" className="social" onClick={() => social('facebook')} disabled={busy}>
          <FacebookLogo /> Facebook
        </button>
        <button type="button" className="social" onClick={() => social('instagram')} disabled={busy}>
          <InstagramLogo /> Instagram
        </button>
      </div>
    </AuthShell>
  );
}
