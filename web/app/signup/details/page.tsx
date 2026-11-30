'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import AuthShell, { Progress } from '@/components/AuthShell';
import { Field, SelectField } from '@/components/Field';
import { ArrowRight, Calendar, Globe, Home, Pin, User } from '@/components/Icons';
import { loadSignup, saveSignup } from '@/components/signupStore';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const THIS_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: 100 }, (_, i) => String(THIS_YEAR - i));
const GENDERS = ['Male', 'Female', 'Other', 'Prefer not to say'];
const COUNTRIES = [
  'India', 'Australia', 'Bangladesh', 'Bhutan', 'Brazil', 'Canada', 'China', 'Fiji', 'France', 'Germany',
  'Guyana', 'Indonesia', 'Ireland', 'Italy', 'Japan', 'Kenya', 'Malaysia', 'Mauritius', 'Nepal', 'Netherlands',
  'New Zealand', 'Nigeria', 'Pakistan', 'Russia', 'Saudi Arabia', 'Singapore', 'South Africa', 'Spain',
  'Sri Lanka', 'Suriname', 'Sweden', 'Switzerland', 'Thailand', 'Trinidad and Tobago', 'United Arab Emirates',
  'United Kingdom', 'United States', 'Other',
];

const daysIn = (month: string, year: string) => {
  const m = MONTHS.indexOf(month);
  if (m < 0) return 31;
  return new Date(Number(year) || 2000, m + 1, 0).getDate();
};

export default function SignupStep2() {
  const router = useRouter();
  const [f, setF] = useState({ day: '', month: '', year: '', gender: '', country: '', address: '', hometown: '' });

  useEffect(() => {
    const s = loadSignup();
    setF((cur) => ({
      ...cur,
      ...Object.fromEntries(Object.entries(s).filter(([k]) => k in cur && s[k as keyof typeof s])),
    }));
  }, []);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF({ ...f, [k]: e.target.value });

  const days = Array.from({ length: daysIn(f.month, f.year) }, (_, i) => String(i + 1));

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    saveSignup(f);
    router.push('/signup/terms');
  };

  return (
    <AuthShell
      badge="Step 2 of 3"
      title="Sign up"
      subtitle="Create your LOTUS account and embark on a beautiful journey."
      progress={<Progress steps={3} current={2} left="Step 2 of 3" right="Personal details" />}
    >
      <form className="form" onSubmit={onSubmit}>
        <p className="label label-tight">Date of birth</p>
        <div className="field dob">
          <span className="field-icon">
            <Calendar />
          </span>
          <select required aria-label="Day" value={f.day} onChange={set('day')} className={f.day ? '' : 'empty'}>
            <option value="" disabled>Day</option>
            {days.map((d) => <option key={d}>{d}</option>)}
          </select>
          <i className="dob-sep" />
          <select required aria-label="Month" value={f.month} onChange={set('month')} className={f.month ? '' : 'empty'}>
            <option value="" disabled>Month</option>
            {MONTHS.map((m) => <option key={m}>{m}</option>)}
          </select>
          <i className="dob-sep" />
          <select required aria-label="Year" value={f.year} onChange={set('year')} className={f.year ? '' : 'empty'}>
            <option value="" disabled>Year</option>
            {YEARS.map((y) => <option key={y}>{y}</option>)}
          </select>
        </div>

        <SelectField icon={<User />} placeholder="Gender" options={GENDERS} required value={f.gender} onChange={set('gender')} />
        <SelectField icon={<Globe />} placeholder="Country" options={COUNTRIES} required value={f.country} onChange={set('country')} />
        <Field icon={<Pin />} placeholder="Present address" autoComplete="street-address" required value={f.address} onChange={set('address')} />
        <Field icon={<Home />} placeholder="Home town" required value={f.hometown} onChange={set('hometown')} />

        <p className="form-error" />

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
