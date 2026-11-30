'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import AuthShell, { Progress } from '@/components/AuthShell';
import { Field } from '@/components/Field';
import { ArrowRight, FacebookLogo, GoogleLogo, InstagramLogo, Lock, Mail } from '@/components/Icons';
import { createClient } from '@/utils/supabase/client';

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
  const [email, setEmail] = useState(checkEmail ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    const { error: signInError } = await createClient().auth.signInWithPassword({ email: email.trim(), password });
    if (signInError) {
      setBusy(false);
      setError(
        signInError.message === 'Invalid login credentials'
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

        {(error || checkEmail) && (
          <p className="form-error" role={error ? 'alert' : 'status'} style={error ? undefined : { color: '#2e7d32' }}>
            {error || 'Account created! Please open the link we emailed you, then sign in here.'}
          </p>
        )}

        <div className="row-between">
          <Link href="#" className="strong-link">
            Forgot password?
          </Link>
          <span className="muted">
            New here?{' '}
            <Link href="/signup" className="orange-link">
              Sign up
            </Link>
          </span>
        </div>

        <button type="submit" className="btn-primary" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'} <ArrowRight />
        </button>
      </form>

      <div className="or or-social">
        <span>or sign in with</span>
      </div>

      <div className="socials">
        <button type="button" className="social">
          <GoogleLogo /> Google
        </button>
        <button type="button" className="social">
          <FacebookLogo /> Facebook
        </button>
        <button type="button" className="social">
          <InstagramLogo /> Instagram
        </button>
      </div>
    </AuthShell>
  );
}
