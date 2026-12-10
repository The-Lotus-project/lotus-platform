'use client';

import { useEffect, useState } from 'react';
import { useSession } from '@/components/app/SessionProvider';
import { ErrorState, Loading } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import { adminSections } from '@/lib/lotus/adminSections';
import { useAdminRole } from './AdminShell';
import MainSwitch from './MainSwitch';
import panel from './panel.module.css';

/** ISO (UTC) → value for <input type="datetime-local"> in the admin's own time zone. */
function toLocalInput(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * Main Switch & Maintenance (section 14): the existing Main Website Switch, the
 * message and expected return time shown on the maintenance screen, and who can
 * still get in while LOTUS is OFF.
 */
export default function MaintenanceView() {
  const { notify } = useSession();
  const role = useAdminRole();
  const isSuper = role === 'super_admin';
  const notice = useLoad(() => adminSections.maintenanceNotice(), []);
  const [message, setMessage] = useState('');
  const [back, setBack] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!notice.data) return;
    setMessage(notice.data.message);
    setBack(toLocalInput(notice.data.expectedBack));
  }, [notice.data]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      notice.setData(await adminSections.setMaintenanceNotice(message.trim(), back ? new Date(back).toISOString() : null));
      notify('Maintenance message saved.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'The message could not be saved.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={panel.page}>
      <header className={panel.pageHead}>
        <div>
          <h1>Main Switch & Maintenance</h1>
          <p>Turn LOTUS on or off for everyone, and choose what visitors see while it is off.</p>
        </div>
      </header>

      <MainSwitch />

      <section className={panel.card} aria-labelledby="maint-msg">
        <h2 id="maint-msg" className={panel.cardTitle}>
          Maintenance screen message
        </h2>
        {notice.loading && !notice.data && <Loading lines={2} />}
        {notice.error && <ErrorState message={notice.error} onRetry={notice.reload} />}
        {notice.data && (
          <form onSubmit={save}>
            <div className={panel.formRow}>
              <label htmlFor="maint-text">Message (optional, up to 400 characters)</label>
              <textarea
                id="maint-text"
                className={ui.textarea}
                rows={3}
                maxLength={400}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                disabled={!isSuper || busy}
                placeholder="We are carrying out maintenance to make LOTUS better for everyone."
              />
            </div>
            <div className={panel.formRow}>
              <label htmlFor="maint-back">Expected back (optional, your time zone)</label>
              <input id="maint-back" type="datetime-local" className={ui.input} value={back} onChange={(e) => setBack(e.target.value)} disabled={!isSuper || busy} />
            </div>
            <div className={panel.formActions}>
              <button type="submit" className={`${ui.btn} ${ui.btnSm}`} disabled={!isSuper || busy}>
                {busy ? 'Saving…' : 'Save message'}
              </button>
              {!isSuper && <span className={panel.lockNote}>Only a Super Admin can change the maintenance message.</span>}
            </div>
            <p className={ui.hint} style={{ marginTop: '1.2rem' }}>
              Leave the message empty to show the standard text. The screen always shows the LOTUS icon and never mentions administrators.
            </p>
          </form>
        )}
      </section>

      <section className={panel.card} aria-labelledby="maint-access">
        <h2 id="maint-access" className={panel.cardTitle}>
          While LOTUS is OFF
        </h2>
        <ul className={panel.depList}>
          <li>Every page, login and sign-up shows the maintenance screen, also for members who were already signed in.</li>
          <li>Authorized maintenance access: Admins and Super Admins can still sign in at /admin/login and use the Admin Panel.</li>
          <li>The database itself refuses member reads and writes while LOTUS is OFF, so the switch cannot be bypassed from a browser.</li>
          <li>Emergency restore: if nobody can reach the Admin Panel, a Super Admin runs EMERGENCY_WEBSITE_ON.sql in the Supabase SQL editor.</li>
          <li>Scheduled maintenance: turning the website off or on at a set time is not automatic. The Vercel Hobby plan runs scheduled jobs at most once a day, so set the expected-back time above and switch manually.</li>
        </ul>
      </section>
    </div>
  );
}
