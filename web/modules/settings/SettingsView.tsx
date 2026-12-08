'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CREATOR_STATUS_LABELS } from '@/lib/lotus';
import { LockIcon, LogoutIcon, MailIcon, PenIcon, ShieldIcon, UserIcon } from '@/components/app/AppIcons';
import LogoutConfirm from '@/components/app/LogoutConfirm';
import { useT } from '@/components/app/Preferences';
import { useSession } from '@/components/app/SessionProvider';
import { Notice, PageHeader } from '@/components/ui/States';
import ui from '@/components/ui/ui.module.css';
import ProfileEditor from '@/modules/profile/modals/ProfileEditor';
import { BlockedSection, DeleteAccountSection, PreferencesSection } from './PrivacySections';
import styles from './settings.module.css';

const MIN_PASSWORD = 8;

/**
 * Account settings: profile details, sign-in email, password, notification and
 * messaging preferences, blocked members, sessions, Content Creator status,
 * the legal documents and account deletion.
 */
export default function SettingsView() {
  const { me, setMe, creator } = useSession();
  const [editing, setEditing] = useState(false);
  const t = useT();

  return (
    <div className={ui.page}>
      <Link href="/settings" className={styles.back}>
        ← {t('Settings')}
      </Link>
      <PageHeader eyebrow="Settings" title="General Settings" subtitle="Manage your profile, sign-in details and sessions." />

      <section className={ui.card} aria-labelledby="s-profile">
        <SectionHead id="s-profile" icon={<UserIcon />} title="Profile" text="How other devotees see you." />
        <dl className={styles.dl}>
          <div>
            <dt>Full name</dt>
            <dd>{me.fullName}</dd>
          </div>
          <div>
            <dt>Username</dt>
            <dd>@{me.username}</dd>
          </div>
          <div>
            <dt>Role</dt>
            <dd>{me.role || '—'}</dd>
          </div>
          <div>
            <dt>Present Address</dt>
            <dd>{me.location || '—'}</dd>
          </div>
        </dl>
        <div className={ui.row}>
          <button type="button" className={ui.btn} onClick={() => setEditing(true)}>
            <PenIcon /> Edit profile
          </button>
          <Link href="/profile" className={ui.btnGhost}>
            View my profile
          </Link>
        </div>
      </section>

      <EmailSection />
      <PasswordSection />

      <section className={ui.card} aria-labelledby="s-creator">
        <SectionHead id="s-creator" icon={<ShieldIcon />} title="Content Creator" text="Approved creators can publish posts and reels." />
        {!creator && <p className={ui.muted}>Checking your status…</p>}
        {creator && (
          <p className={ui.prose}>
            {creator.isAdmin
              ? 'You are a LOTUS administrator and can publish and review applications.'
              : creator.canPublish
                ? 'You are an approved Content Creator.'
                : creator.application
                  ? `Your application is ${CREATOR_STATUS_LABELS[creator.application.status]}.`
                  : 'You have not applied yet. Press the + button at the top to apply.'}
          </p>
        )}
        {creator?.isAdmin && (
          <Link href="/admin" className={ui.btnGhost} style={{ marginTop: '1.2rem' }}>
            Open Admin Panel
          </Link>
        )}
      </section>

      <PreferencesSection />
      <BlockedSection />

      <SessionsSection />

      <section className={ui.card} aria-labelledby="s-legal">
        <SectionHead id="s-legal" icon={<LockIcon />} title="Privacy & terms" text="How LOTUS uses and protects your information." />
        <div className={ui.row}>
          <Link href="/terms" className={ui.btnGhost}>
            Terms of Service & Privacy Policy
          </Link>
          <Link href="/feedback" className={ui.btnGhost}>
            Ask a question or report a problem
          </Link>
        </div>
      </section>

      <DeleteAccountSection />

      {editing && (
        <ProfileEditor profile={me} initial="basic" onClose={() => setEditing(false)} onSaved={setMe} />
      )}
    </div>
  );
}

/** This device / every device. Used in General Settings and in Security & Privacy. */
export function SessionsSection() {
  const { api, notify } = useSession();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState<'ask' | 'busy' | null>(null);

  const logout = async () => {
    setLoggingOut('busy');
    try {
      await api.signOut();
      router.replace('/login');
      router.refresh();
    } catch (e) {
      setLoggingOut('ask');
      notify(e instanceof Error ? e.message : 'Could not log out.', 'error');
    }
  };

  return (
    <section className={ui.card} aria-labelledby="s-sessions">
        <SectionHead id="s-sessions" icon={<LogoutIcon />} title="Sessions" text="Sign out here, or on every device where you are signed in." />
        <div className={ui.row}>
          <button type="button" className={ui.btnGhost} onClick={() => setLoggingOut('ask')}>
            Log out of this device
          </button>
          <button
            type="button"
            className={ui.btnDanger}
            onClick={async () => {
              if (!window.confirm('Log out of LOTUS on every device, including this one?')) return;
              try {
                await api.signOutEverywhere();
                router.replace('/login');
                router.refresh();
              } catch (e) {
                notify(e instanceof Error ? e.message : 'Could not log out everywhere.', 'error');
              }
            }}
          >
            Log out everywhere
          </button>
        </div>
    {loggingOut && <LogoutConfirm busy={loggingOut === 'busy'} onCancel={() => setLoggingOut(null)} onConfirm={logout} />}
    </section>
  );
}

export function SectionHead({ id, icon, title, text }: { id: string; icon: React.ReactNode; title: string; text: string }) {
  return (
    <div className={styles.head}>
      <span className={styles.icon} aria-hidden>
        {icon}
      </span>
      <div>
        <h2 id={id} className={ui.h2}>
          {title}
        </h2>
        <p className={ui.muted}>{text}</p>
      </div>
    </div>
  );
}

function EmailSection() {
  const { api, me } = useSession();
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return setResult({ tone: 'error', text: 'Enter a valid email address.' });
    setSaving(true);
    setResult(null);
    try {
      await api.changeEmail(email);
      setResult({ tone: 'ok', text: `We sent a confirmation link to ${email.trim()}. Your email changes after you open it.` });
      setEmail('');
    } catch (err) {
      setResult({ tone: 'error', text: err instanceof Error ? err.message : 'Could not change your email.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className={ui.card} onSubmit={save} aria-labelledby="s-email" noValidate>
      <SectionHead id="s-email" icon={<MailIcon />} title="Sign-in email" text={me.email ? `Currently ${me.email}` : 'The email you use to log in.'} />
      <div className={styles.inline}>
        <label className={ui.field}>
          <span className={ui.label}>New email</span>
          <input type="email" autoComplete="email" className={ui.input} value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <button type="submit" className={ui.btn} disabled={saving || !email.trim()}>
          {saving ? 'Sending…' : 'Change email'}
        </button>
      </div>
      {result && <Notice tone={result.tone}>{result.text}</Notice>}
    </form>
  );
}

export function PasswordSection() {
  const { api } = useSession();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [touched, setTouched] = useState(false);
  const [result, setResult] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const error =
    password.length < MIN_PASSWORD
      ? `Use at least ${MIN_PASSWORD} characters.`
      : !/[A-Za-z]/.test(password) || !/\d/.test(password)
        ? 'Use letters and at least one number.'
        : password !== confirm
          ? 'The two passwords do not match.'
          : null;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (error) return;
    setSaving(true);
    setResult(null);
    try {
      await api.changePassword(password);
      setResult({ tone: 'ok', text: 'Your password was changed.' });
      setPassword('');
      setConfirm('');
      setTouched(false);
    } catch (err) {
      setResult({ tone: 'error', text: err instanceof Error ? err.message : 'Could not change your password.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className={ui.card} onSubmit={save} aria-labelledby="s-password" noValidate>
      <SectionHead id="s-password" icon={<LockIcon />} title="Password" text="Choose a strong password you do not use elsewhere." />
      <div className={ui.formGrid}>
        <label className={ui.field}>
          <span className={ui.label}>New password</span>
          <input type="password" autoComplete="new-password" className={`${ui.input} ${touched && error ? ui.invalid : ''}`} value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <label className={ui.field}>
          <span className={ui.label}>Confirm new password</span>
          <input type="password" autoComplete="new-password" className={`${ui.input} ${touched && error ? ui.invalid : ''}`} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </label>
      </div>
      {touched && error && (
        <p className={ui.error} role="alert" style={{ marginTop: '0.8rem' }}>
          {error}
        </p>
      )}
      <div className={ui.row} style={{ marginTop: '1.4rem' }}>
        <button type="submit" className={ui.btn} disabled={saving || !password}>
          {saving ? 'Saving…' : 'Change password'}
        </button>
      </div>
      {result && <Notice tone={result.tone}>{result.text}</Notice>}
    </form>
  );
}
