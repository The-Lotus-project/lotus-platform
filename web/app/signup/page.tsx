'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import AuthShell, { Progress } from '@/components/AuthShell';
import { Field } from '@/components/Field';
import { ArrowRight, Lock, Mail, Phone, Shield, User } from '@/components/Icons';
import { loadSignup, saveSignup } from '@/components/signupStore';
import { keepSignupPassword } from '@/components/signupSecret';

export default function SignupStep1() {
  const router = useRouter();
  const [form, setForm] = useState({ fullName: '', email: '', mobile: '', password: '', confirm: '' });
  const [error, setError] = useState('');

  useEffect(() => {
    const saved = loadSignup();
    setForm((f) => ({ ...f, fullName: saved.fullName ?? '', email: saved.email ?? '', mobile: saved.mobile ?? '' }));
  }, []);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [k]: e.target.value });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (form.password.length < 8) return setError('Password must be at least 8 characters.');
    if (form.password !== form.confirm) return setError('Passwords do not match.');
    setError('');
    saveSignup({ fullName: form.fullName, email: form.email, mobile: form.mobile });
    keepSignupPassword(form.password);
    router.push('/signup/details');
  };

  return (
    <AuthShell
      badge="Step 1 of 3"
      title="Sign up"
      subtitle="Create your LOTUS account and embark on a beautiful journey."
      progress={<Progress steps={3} current={1} left="Step 1 of 3" right="Account details" />}
    >
      <form className="form" onSubmit={onSubmit}>
        <Field icon={<User />} placeholder="Full name" autoComplete="name" required value={form.fullName} onChange={set('fullName')} />
        <Field icon={<Mail />} type="email" placeholder="Email address" autoComplete="email" required value={form.email} onChange={set('email')} />
        <Field icon={<Phone />} type="tel" placeholder="Mobile number" autoComplete="tel" required value={form.mobile} onChange={set('mobile')} />
        <Field icon={<Lock />} type="password" placeholder="Password" autoComplete="new-password" required value={form.password} onChange={set('password')} />
        <Field icon={<Shield />} type="password" placeholder="Confirm password" autoComplete="new-password" required value={form.confirm} onChange={set('confirm')} />

        <p className="form-error" role="alert">
          {error}
        </p>

        <button type="submit" className="btn-primary">
          Continue <ArrowRight />
        </button>
      </form>

      <p className="switch">
        Already have an account?{' '}
        <Link href="/login" className="orange-link">
          Login
        </Link>
      </p>
    </AuthShell>
  );
}
