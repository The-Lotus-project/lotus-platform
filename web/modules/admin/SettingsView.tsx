'use client';

import { useState } from 'react';
import { useSession } from '@/components/app/SessionProvider';
import { ErrorState, Loading } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import { ADMIN_ROLE_LABELS } from '@/lib/lotus';
import { useAdminRole } from './AdminShell';
import panel from './panel.module.css';

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

/**
 * Website Settings: the Main Website Switch (Super Admin only, enforced in set_website_online())
 * and a read-out of the settings LOTUS already has. Nothing else is configurable here.
 */
export default function SettingsView() {
  const { api, notify } = useSession();
  const role = useAdminRole();
  const status = useLoad(() => api.getWebsiteStatus(), [api]);
  const [busy, setBusy] = useState(false);
  const s = status.data;

  const flip = async () => {
    if (!s) return;
    const next = !s.online;
    const ok = window.confirm(
      next
        ? 'Turn the LOTUS website ON?\n\nMembers and visitors will be able to use LOTUS again straight away.'
        : 'Turn the LOTUS website OFF?\n\nEvery visitor and member, including people who are signed in now, will see the maintenance page and cannot log in, sign up or use any feature. Administrators keep access to the Admin Panel. No data is deleted.',
    );
    if (!ok) return;
    setBusy(true);
    try {
      status.setData(await api.setWebsiteOnline(next));
      notify(next ? 'The website is ON. LOTUS is open again.' : 'The website is OFF. Members now see the maintenance page.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'The switch could not be changed.', 'error');
      status.reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={panel.page}>
      <header className={panel.pageHead}>
        <div>
          <h1>Website Settings</h1>
          <p>The Main Website Switch and the settings LOTUS uses today.</p>
        </div>
      </header>

      {status.loading && !s && (
        <div className={panel.card}>
          <Loading lines={3} />
        </div>
      )}
      {status.error && <ErrorState message={status.error} onRetry={status.reload} />}
      {s && (
        <section className={`${panel.switchCard} ${s.online ? panel.switchOn : panel.switchOff}`} aria-labelledby="main-switch">
          <div>
            <h2 id="main-switch">MAIN WEBSITE SWITCH</h2>
            <p>
              {s.online
                ? 'The website is ON. Visitors can open LOTUS, and members can log in and use every feature.'
                : 'The website is OFF. Every public and member page, login and sign-up shows the maintenance page, including for people who were already signed in. Administrators can still use the Admin Panel.'}
            </p>
            <p className={panel.meta}>
              {s.changedAt ? `Last changed ${when(s.changedAt)}${s.changedBy ? ` by ${s.changedBy.fullName}${s.changedBy.username ? ` (@${s.changedBy.username})` : ''}` : ''}.` : 'Not changed since the Admin Panel was installed.'}
            </p>
            {!s.canChange && <p className={panel.lockNote}>Only a Super Admin can turn the website on or off. You are signed in as {ADMIN_ROLE_LABELS[role]}.</p>}
          </div>
          <div className={panel.switchSide}>
            <button
              type="button"
              role="switch"
              aria-checked={s.online}
              aria-labelledby="main-switch"
              className={panel.switchBtn}
              onClick={flip}
              disabled={busy || !s.canChange}
            />
            <span className={panel.status}>
              <i className={`${panel.dot} ${s.online ? '' : panel.dotOff}`} aria-hidden />
              {busy ? 'Saving…' : s.online ? 'ON' : 'OFF'}
            </span>
          </div>
        </section>
      )}

      <section className={panel.card} aria-labelledby="current-settings">
        <h2 id="current-settings" className={panel.cardTitle}>
          Current settings
        </h2>
        <div className={panel.settingRows}>
          <div className={panel.settingRow}>
            <span>Who can publish posts and reels</span>
            <span>Approved Content Creators and administrators (Creator Applications).</span>
          </div>
          <div className={panel.settingRow}>
            <span>Social sign-in</span>
            <span>{process.env.NEXT_PUBLIC_AUTH_PROVIDERS?.trim() ? process.env.NEXT_PUBLIC_AUTH_PROVIDERS : 'Off (email and password only)'}</span>
          </div>
          <div className={panel.settingRow}>
            <span>Donations page</span>
            <span>{process.env.NEXT_PUBLIC_DONATION_URL?.trim() ? 'On (hands off to your donation provider)' : 'Off'}</span>
          </div>
        </div>
        <p className={ui.hint} style={{ marginTop: '1.2rem' }}>
          These come from the hosting settings (Vercel environment variables) and are shown here for reference.
        </p>
      </section>
    </div>
  );
}
