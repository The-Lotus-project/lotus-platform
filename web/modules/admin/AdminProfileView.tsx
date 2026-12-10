'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import Avatar from '@/components/app/Avatar';
import { useSession } from '@/components/app/SessionProvider';
import { useDesktopMode } from '@/components/desktop/useDesktopMode';
import ImageField from '@/components/ui/ImageField';
import { ErrorState, Loading } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import { ADMIN_ROLE_LABELS, type AuditEntry } from '@/lib/lotus';
import { adminSections, type AdminPrefs } from '@/lib/lotus/adminSections';
import { getSupabase } from '@/lib/supabase/client';
import { ADMIN_NAV, ThemeToggle, useAdminRole } from './AdminShell';
import { auditLabel } from './auditLabels';
import panel from './panel.module.css';

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';

/** "Mozilla/5.0 (Windows NT 10.0; …) Chrome/131…" → "Chrome on Windows" */
function device(ua: string): string {
  if (!ua) return 'Unknown device';
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone / iPad' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'unknown system';
  return `${browser} on ${os}`;
}

/** What each role may do (read-only here: an admin can never change their own role). */
const PERMISSIONS: Record<'admin' | 'super_admin', string[]> = {
  admin: [
    'Dashboard, reports and audit logs',
    'Member Management: suspend and reactivate members',
    'Content Management and reported content',
    'Content Creator applications',
    'Communities, advertisements and right sidebar pins',
    'Support requests and member-wide notices',
  ],
  super_admin: [
    'Everything an Admin can do',
    'Main Website Switch and the maintenance message',
    'Give, change and remove admin roles',
    'Record verified backups',
  ],
};

const START_PAGES = ADMIN_NAV.map((n) => ({ value: n.href === '/admin' ? 'dashboard' : n.href.replace('/admin/', ''), label: n.label }));

/** My Admin Profile: opened from the photo and name at the top right of the Admin Panel. */
export default function AdminProfileView() {
  const { api, me, setMe, notify } = useSession();
  const role = useAdminRole();
  const router = useRouter();
  const account = useLoad(() => adminSections.myAccount(), []);
  const myActivity = useLoad(() => api.listAuditLog(null), [api]);
  const [desktop, setDesktop] = useDesktopMode();

  const [person, setPerson] = useState({ fullName: me.fullName, bio: me.bio ?? '', avatarUrl: me.avatarUrl ?? '' });
  const [extra, setExtra] = useState({ designation: '', phone: '', address: '' });
  const [prefs, setPrefs] = useState<AdminPrefs>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState({ next: '', again: '' });

  useEffect(() => {
    const a = account.data;
    if (!a) return;
    setExtra({ designation: a.designation, phone: a.phone, address: a.address });
    setPrefs(a.prefs);
  }, [account.data]);

  const run = async (key: string, fn: () => Promise<void>, ok: string) => {
    setBusy(key);
    try {
      await fn();
      notify(ok);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'That did not work. Please try again.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const savePersonal = (e: React.FormEvent) => {
    e.preventDefault();
    run(
      'personal',
      async () => {
        const updated = await api.updateProfile({ fullName: person.fullName.trim(), bio: person.bio.trim(), avatarUrl: person.avatarUrl || null });
        setMe(updated);
        await adminSections.updateMyProfile({ ...extra, prefs });
        account.reload();
      },
      'Profile saved.',
    );
  };

  const saveContact = (e: React.FormEvent) => {
    e.preventDefault();
    run(
      'contact',
      async () => {
        await adminSections.updateMyProfile({ ...extra, prefs });
        account.reload();
      },
      'Contact information saved.',
    );
  };

  const savePrefs = (next: AdminPrefs) => {
    setPrefs(next);
    run('prefs', () => adminSections.updateMyProfile({ ...extra, prefs: next }), 'Preferences saved.');
  };

  const changeEmail = (e: React.FormEvent) => {
    e.preventDefault();
    run(
      'email',
      async () => {
        await api.changeEmail(email.trim());
        setEmail('');
      },
      'Check both inboxes: the change only happens after you confirm the link Supabase emails you.',
    );
  };

  const changePassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.next !== pw.again) return notify('The two passwords are not the same.', 'error');
    run(
      'password',
      async () => {
        await api.changePassword(pw.next);
        setPw({ next: '', again: '' });
      },
      'Password changed.',
    );
  };

  const signOutOthers = () =>
    run(
      'others',
      async () => {
        const { error } = await getSupabase().auth.signOut({ scope: 'others' });
        if (error) throw new Error(error.message);
        account.reload();
      },
      'Signed out on every other device.',
    );

  const signOut = async () => {
    await getSupabase().auth.signOut().catch(() => undefined);
    router.replace('/admin/login');
    router.refresh();
  };

  const a = account.data;
  const mine: AuditEntry[] = (myActivity.data?.entries ?? []).filter((e) => e.actor?.id === me.id).slice(0, 10);

  return (
    <div className={panel.page}>
      <header className={panel.pageHead}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1.6rem' }}>
          <Avatar user={me} size={64} link={false} />
          <div>
            <h1>{me.fullName || 'My Admin Profile'}</h1>
            <p>
              {ADMIN_ROLE_LABELS[role]}
              {a?.designation ? ` · ${a.designation}` : ''}
              {a ? ` · administrator since ${new Date(a.adminSince).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}` : ''}
            </p>
          </div>
        </div>
      </header>

      {account.loading && !a && (
        <div className={panel.card}>
          <Loading lines={4} />
        </div>
      )}
      {account.error && <ErrorState message={account.error} onRetry={account.reload} />}

      {a && (
        <>
          {/* A. Personal information */}
          <section className={panel.card} aria-labelledby="p-personal">
            <h2 id="p-personal" className={panel.cardTitle}>
              Personal information
            </h2>
            <form onSubmit={savePersonal}>
              <div className={panel.grid2}>
                <div>
                  <ImageField label="Profile picture" value={person.avatarUrl} onChange={(url) => setPerson({ ...person, avatarUrl: url })} bucket="avatars" onBusy={(b) => setBusy(b ? 'upload' : null)} />
                </div>
                <div>
                  <div className={panel.formRow}>
                    <label htmlFor="p-name">Full name</label>
                    <input id="p-name" className={ui.input} value={person.fullName} onChange={(e) => setPerson({ ...person, fullName: e.target.value })} required maxLength={80} />
                  </div>
                  <div className={panel.formRow}>
                    <label htmlFor="p-desig">Designation</label>
                    <input id="p-desig" className={ui.input} value={extra.designation} onChange={(e) => setExtra({ ...extra, designation: e.target.value })} maxLength={80} placeholder="e.g. Community Manager" />
                  </div>
                  <div className={panel.formRow}>
                    <label htmlFor="p-bio">Short bio</label>
                    <textarea id="p-bio" className={ui.textarea} rows={3} value={person.bio} onChange={(e) => setPerson({ ...person, bio: e.target.value })} maxLength={300} />
                  </div>
                </div>
              </div>
              <div className={panel.formActions}>
                <button type="submit" className={`${ui.btn} ${ui.btnSm}`} disabled={!!busy}>
                  {busy === 'personal' ? 'Saving…' : 'Save'}
                </button>
                <span className={ui.hint}>Picture, name and bio are your LOTUS member profile too, so members see the same.</span>
              </div>
            </form>
          </section>

          {/* B. Contact information */}
          <section className={panel.card} aria-labelledby="p-contact">
            <h2 id="p-contact" className={panel.cardTitle}>
              Contact information
            </h2>
            <form onSubmit={saveContact}>
              <div className={panel.grid2}>
                <div className={panel.formRow}>
                  <label htmlFor="p-phone">Phone number</label>
                  <input id="p-phone" className={ui.input} value={extra.phone} onChange={(e) => setExtra({ ...extra, phone: e.target.value })} maxLength={30} placeholder="+91 …" inputMode="tel" />
                </div>
                <div className={panel.formRow}>
                  <label htmlFor="p-addr">Address</label>
                  <input id="p-addr" className={ui.input} value={extra.address} onChange={(e) => setExtra({ ...extra, address: e.target.value })} maxLength={300} />
                </div>
              </div>
              <div className={panel.formActions}>
                <button type="submit" className={`${ui.btn} ${ui.btnSm}`} disabled={!!busy}>
                  {busy === 'contact' ? 'Saving…' : 'Save contact information'}
                </button>
                <span className={ui.hint}>Only you see your phone and address here. They are never shown to members.</span>
              </div>
            </form>
            <form onSubmit={changeEmail} style={{ marginTop: '2rem' }}>
              <div className={panel.formRow}>
                <label htmlFor="p-email">Email address: {a.email}</label>
                <input id="p-email" type="email" className={ui.input} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="New email address" required />
              </div>
              <button type="submit" className={`${ui.btnGhost} ${ui.btnSm}`} disabled={!!busy || !email.trim()}>
                {busy === 'email' ? 'Sending…' : 'Change email (needs verification)'}
              </button>
            </form>
          </section>

          {/* C. Security & privacy */}
          <section className={panel.card} aria-labelledby="p-security">
            <h2 id="p-security" className={panel.cardTitle}>
              Security & privacy
            </h2>
            <div className={panel.grid2}>
              <form onSubmit={changePassword}>
                <h3 className={panel.cardTitle} style={{ fontSize: '1.5rem' }}>
                  Change password
                </h3>
                <div className={panel.formRow}>
                  <label htmlFor="p-pw">New password</label>
                  <input id="p-pw" type="password" autoComplete="new-password" className={ui.input} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} minLength={8} required />
                </div>
                <div className={panel.formRow}>
                  <label htmlFor="p-pw2">New password again</label>
                  <input id="p-pw2" type="password" autoComplete="new-password" className={ui.input} value={pw.again} onChange={(e) => setPw({ ...pw, again: e.target.value })} minLength={8} required />
                </div>
                <button type="submit" className={`${ui.btn} ${ui.btnSm}`} disabled={!!busy}>
                  {busy === 'password' ? 'Saving…' : 'Change password'}
                </button>
              </form>
              <div>
                <h3 className={panel.cardTitle} style={{ fontSize: '1.5rem' }}>
                  Two-factor authentication
                </h3>
                <p>
                  {a.mfaEnabled ? <span className={panel.pill}>On</span> : <span className={`${panel.pill} ${panel.pillOff}`}>Off</span>}
                </p>
                <p className={ui.hint} style={{ marginTop: '0.8rem' }}>
                  Setting it up from here comes in a follow-up update: the login pages first need the step that asks for the 6-digit code, otherwise turning it on would not protect anything.
                </p>
              </div>
            </div>

            <h3 className={panel.cardTitle} style={{ fontSize: '1.5rem', marginTop: '2rem' }}>
              Active sessions ({a.sessions.length})
              <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={signOutOthers} disabled={!!busy || a.sessions.length < 2}>
                {busy === 'others' ? 'Signing out…' : 'Sign out other devices'}
              </button>
            </h3>
            {a.sessions.length === 0 ? (
              <p className={ui.hint}>No sessions found.</p>
            ) : (
              <ul className={panel.activity}>
                {a.sessions.map((s) => (
                  <li key={s.id}>
                    <span>
                      <b>{device(s.userAgent)}</b>
                      <br />
                      <small>
                        Signed in {when(s.createdAt)}
                        {s.ip ? ` · IP ${s.ip}` : ''}
                      </small>
                    </span>
                    <time dateTime={s.lastActiveAt}>active {when(s.lastActiveAt)}</time>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* D + E. Notifications, appearance and preferences */}
          <section className={panel.grid2}>
            <div className={panel.card}>
              <h2 className={panel.cardTitle}>Notification preferences</h2>
              {(
                [
                  ['emailNotifications', 'Email notifications'],
                  ['securityAlerts', 'Security alerts'],
                  ['adminNotifications', 'Administrative notifications'],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className={ui.check} style={{ display: 'flex', gap: '0.8rem', marginBottom: '1rem' }}>
                  <input type="checkbox" checked={prefs[k] !== false} onChange={(e) => savePrefs({ ...prefs, [k]: e.target.checked })} disabled={!!busy} /> {label}
                </label>
              ))}
              <p className={ui.hint}>Saved now. LOTUS does not send emails yet (it needs an email service), so these take effect once email sending is set up.</p>
            </div>
            <div className={panel.card}>
              <h2 className={panel.cardTitle}>Appearance & preferences</h2>
              <div className={panel.settingRows}>
                <div className={panel.settingRow}>
                  <span>Light / Dark theme</span>
                  <span>
                    <ThemeToggle /> <small className={panel.rowNote}>Saved in this browser.</small>
                  </span>
                </div>
                <div className={panel.settingRow}>
                  <span>Desktop Mode</span>
                  <span>
                    <label className={ui.check} style={{ display: 'flex', gap: '0.8rem' }}>
                      <input type="checkbox" checked={desktop} onChange={(e) => setDesktop(e.target.checked)} /> Show the full desktop layout on this device
                    </label>
                  </span>
                </div>
                <div className={panel.settingRow}>
                  <span>Language</span>
                  <span>
                    English in the Admin Panel. <Link href="/settings/language">Website language</Link> (English, Hindi, Bengali) is set in LOTUS Settings.
                  </span>
                </div>
                <div className={panel.settingRow}>
                  <label htmlFor="p-start">Start page after sign-in</label>
                  <span>
                    <select id="p-start" className={ui.select} value={prefs.dashboardStart ?? 'dashboard'} onChange={(e) => savePrefs({ ...prefs, dashboardStart: e.target.value })} disabled={!!busy}>
                      {START_PAGES.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* F. Account & permissions */}
          <section className={panel.card} aria-labelledby="p-perm">
            <h2 id="p-perm" className={panel.cardTitle}>
              Account & permissions
            </h2>
            <div className={panel.settingRows}>
              <div className={panel.settingRow}>
                <span>Current role</span>
                <span>
                  <span className={`${panel.pill} ${role === 'super_admin' ? panel.pillBrand : panel.pillGrey}`}>{ADMIN_ROLE_LABELS[role]}</span>
                </span>
              </div>
              <div className={panel.settingRow}>
                <span>Access level</span>
                <span>{role === 'super_admin' ? 'Full platform control' : 'Assigned administrative capabilities'}</span>
              </div>
              <div className={panel.settingRow}>
                <span>Permissions (read-only)</span>
                <span>
                  <ul className={panel.depList}>
                    {(role === 'super_admin' ? PERMISSIONS.super_admin : PERMISSIONS.admin).map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                  <small className={panel.rowNote}>Only a Super Admin can change roles, and nobody can change their own.</small>
                </span>
              </div>
            </div>
          </section>

          {/* G. Login & activity history */}
          <section className={panel.card} aria-labelledby="p-hist">
            <h2 id="p-hist" className={panel.cardTitle}>
              Login & activity history
              <Link href="/admin/audit-logs">All activity</Link>
            </h2>
            <p style={{ marginBottom: '1.2rem' }}>
              Last sign-in: <b>{when(a.lastSignInAt)}</b>. Recent sign-ins are listed under Active sessions above.
            </p>
            {mine.length === 0 ? (
              <p className={ui.hint}>No administrative actions by you in the latest activity.</p>
            ) : (
              <ul className={panel.activity}>
                {mine.map((e) => (
                  <li key={e.id}>
                    <span>{auditLabel(e)}</span>
                    <time dateTime={e.createdAt}>{when(e.createdAt)}</time>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* H. Account actions */}
          <section className={panel.card} aria-labelledby="p-actions">
            <h2 id="p-actions" className={panel.cardTitle}>
              Account actions
            </h2>
            <div className={panel.formActions}>
              <a href="#p-pw" className={`${ui.btnGhost} ${ui.btnSm}`}>
                Change password
              </a>
              <button type="button" className={`${ui.btnDanger} ${ui.btnSm}`} onClick={signOut}>
                Sign out
              </button>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
