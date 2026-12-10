'use client';

import Link from 'next/link';
import Avatar from '@/components/app/Avatar';
import { ErrorState, Loading } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import { ADMIN_ROLE_LABELS } from '@/lib/lotus';
import { adminSections } from '@/lib/lotus/adminSections';
import { auditLabel } from './auditLabels';
import panel from './panel.module.css';

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Never';

/** What each role may do today. Every rule is enforced in the database, not only hidden in the menu. */
const ROLES: { role: string; can: string; status: string }[] = [
  { role: 'Super Admin', can: 'Everything an Admin can do, plus the Main Website Switch, maintenance message, admin roles and backup records.', status: 'Active' },
  { role: 'Admin', can: 'Members (suspend and reactivate), content moderation, creator applications, right sidebar and ads, communities, support, reports and audit logs.', status: 'Active' },
  { role: 'Community Admin / Moderator', can: 'Inside one community: manage its members and roles (admin) or remove its posts (moderator).', status: 'Active' },
  { role: 'Content Creator', can: 'Publish posts and reels after an approved application.', status: 'Active' },
  { role: 'Member', can: 'Standard LOTUS features.', status: 'Active' },
  { role: 'Moderator (platform)', can: 'Planned: content moderation only, without member or settings access.', status: 'Not yet' },
  { role: 'Super Community Creator', can: 'Planned with Super Communities (stage 2).', status: 'Not yet' },
];

/** Security & Access Control (section 8). */
export default function SecurityView() {
  const data = useLoad(() => adminSections.securityOverview(), []);
  const d = data.data;

  return (
    <div className={panel.page}>
      <header className={panel.pageHead}>
        <div>
          <h1>Security & Access Control</h1>
          <p>Administrator accounts, roles, two-factor status, sessions and security events.</p>
        </div>
        <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={data.reload}>
          Refresh
        </button>
      </header>

      {data.loading && !d && (
        <div className={panel.card}>
          <Loading lines={4} />
        </div>
      )}
      {data.error && <ErrorState message={data.error} onRetry={data.reload} />}
      {d && (
        <>
          <section className={panel.card} aria-labelledby="admins">
            <h2 id="admins" className={panel.cardTitle}>
              Admin accounts ({d.admins.length})<Link href="/admin/members">Manage roles in Member Management</Link>
            </h2>
            <div className={panel.tableWrap}>
              <table className={panel.table}>
                <thead>
                  <tr>
                    <th>Administrator</th>
                    <th>Role</th>
                    <th>Two-factor</th>
                    <th className={panel.num}>Open sessions</th>
                    <th>Last sign-in</th>
                  </tr>
                </thead>
                <tbody>
                  {d.admins.map((a) => (
                    <tr key={a.userId}>
                      <td>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                          <Avatar user={{ fullName: a.fullName || '?', username: a.username, avatarUrl: a.avatarUrl }} size={32} link={false} />
                          <span>
                            <b>{a.fullName || 'No name'}</b>
                            <br />
                            <small className={ui.muted}>
                              {a.username ? `@${a.username}` : ''}
                              {a.designation ? ` · ${a.designation}` : ''}
                            </small>
                          </span>
                        </span>
                      </td>
                      <td>
                        <span className={`${panel.pill} ${a.role === 'super_admin' ? panel.pillBrand : panel.pillGrey}`}>{ADMIN_ROLE_LABELS[a.role]}</span>
                      </td>
                      <td>{a.mfaEnabled ? <span className={panel.pill}>On</span> : <span className={`${panel.pill} ${panel.pillOff}`}>Off</span>}</td>
                      <td className={panel.num}>{a.openSessions}</td>
                      <td>{when(a.lastSignInAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className={ui.hint} style={{ marginTop: '1.2rem' }}>
              Only a Super Admin can add, change or remove administrators, and nobody can change their own role. {d.membersWithMfa} account{d.membersWithMfa === 1 ? '' : 's'} on LOTUS use two-factor sign-in.
            </p>
          </section>

          <section className={panel.card} aria-labelledby="roles">
            <h2 id="roles" className={panel.cardTitle}>
              Roles and permissions
            </h2>
            <div className={panel.tableWrap}>
              <table className={panel.table}>
                <thead>
                  <tr>
                    <th>Role</th>
                    <th>What it can do</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {ROLES.map((r) => (
                    <tr key={r.role}>
                      <td>
                        <b>{r.role}</b>
                      </td>
                      <td>{r.can}</td>
                      <td>
                        <span className={`${panel.pill} ${r.status === 'Active' ? '' : panel.pillGrey}`}>{r.status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className={panel.card} aria-labelledby="events">
            <h2 id="events" className={panel.cardTitle}>
              Security events<Link href="/admin/audit-logs">All activity</Link>
            </h2>
            {d.securityEvents.length === 0 ? (
              <p className={ui.hint}>No role changes, suspensions or switch changes recorded yet.</p>
            ) : (
              <ul className={panel.activity}>
                {d.securityEvents.map((e) => (
                  <li key={e.id}>
                    <span>
                      <b>{auditLabel({ action: e.action, targetType: e.targetType, details: e.details })}</b>
                      <br />
                      <small>by {e.actorName || 'SQL editor / system'}</small>
                    </span>
                    <time dateTime={e.at}>{when(e.at)}</time>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={panel.card} aria-labelledby="sec-deps">
            <h2 id="sec-deps" className={panel.cardTitle}>
              Where the rest lives
            </h2>
            <ul className={panel.depList}>
              <li>Failed login attempts and the full login history are kept by Supabase Auth, not in the LOTUS database. See Supabase → Logs → Auth.</li>
              <li>Your own sessions and two-factor sign-in are in My Admin Profile (bottom of the menu).</li>
              <li>CAPTCHA on login and sign-up: Website Settings.</li>
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
