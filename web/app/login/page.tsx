'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import AuthShell, { Progress } from '@/components/AuthShell';
import { Field } from '@/components/Field';
import { ArrowRight, FacebookLogo, GoogleLogo, InstagramLogo, Lock, Mail } from '@/components/Icons';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    // TODO: call your authentication API here, e.g.
    // await fetch('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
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

        <button type="submit" className="btn-primary">
          Sign in <ArrowRight />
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
