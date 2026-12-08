'use client';

import Link from 'next/link';
import { CheckCircleIcon, FlagIcon, GlobeIcon, UsersIcon, UserIcon } from '@/components/app/AppIcons';
import { useSession } from '@/components/app/SessionProvider';
import { ErrorState, Loading } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import { auditLabel, auditNote } from './auditLabels';
import panel from './panel.module.css';

const n = (v: number) => v.toLocaleString();
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** Admin Dashboard: real figures from the database (admin_dashboard_stats) and the latest audit entries. */
export default function DashboardView() {
  const { api } = useSession();
  const stats = useLoad(() => api.getAdminStats(), [api]);
  const activity = useLoad(() => api.listAuditLog(null), [api]);
  const s = stats.data;

  return (
    <div className={panel.page}>
      <header className={panel.pageHead}>
        <div>
          <h1>Dashboard</h1>
          <p>Live figures from the LOTUS database{s ? `, counted at ${when(s.generatedAt)}` : ''}.</p>
        </div>
        <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => (stats.reload(), activity.reload())}>
          Refresh
        </button>
      </header>

      {stats.loading && !s && (
        <div className={panel.card}>
          <Loading label="Loading figures" lines={3} />
        </div>
      )}
      {stats.error && <ErrorState message={stats.error} onRetry={stats.reload} />}
      {s && (
        <section className={panel.stats} aria-label="Key figures">
          <Link href="/admin/members" className={panel.stat}>
            <span className={panel.statLabel}>
              <UsersIcon /> Total Members
            </span>
            <span className={panel.statValue}>{n(s.totalMembers)}</span>
            <span className={panel.statNote}>{s.suspendedMembers ? `${n(s.suspendedMembers)} suspended` : 'Every LOTUS account'}</span>
          </Link>
          <Link href="/admin/members" className={panel.stat}>
            <span className={panel.statLabel}>
              <UserIcon /> Active Members
            </span>
            <span className={panel.statValue}>{n(s.activeMembers)}</span>
            <span className={panel.statNote}>Signed in during the last 30 days</span>
          </Link>
          <Link href="/admin/creator-applications" className={panel.stat}>
            <span className={panel.statLabel}>
              <CheckCircleIcon /> Pending Creator Applications
            </span>
            <span className={panel.statValue}>{n(s.pendingApplications)}</span>
            <span className={panel.statNote}>{s.underReviewApplications ? `${n(s.underReviewApplications)} more under review` : 'Waiting for a decision'}</span>
          </Link>
          <Link href="/admin/content" className={panel.stat}>
            <span className={panel.statLabel}>
              <FlagIcon /> Published Posts
            </span>
            <span className={panel.statValue}>{n(s.publishedPosts)}</span>
            <span className={panel.statNote}>{s.hiddenPosts ? `${n(s.hiddenPosts)} hidden by moderators` : 'Visible on LOTUS'}</span>
          </Link>
          <Link href="/admin/settings" className={panel.stat}>
            <span className={panel.statLabel}>
              <GlobeIcon /> Website Status
            </span>
            <span className={`${panel.statValue} ${panel.status}`}>
              <i className={`${panel.dot} ${s.websiteOnline ? '' : panel.dotOff}`} aria-hidden />
              {s.websiteOnline ? 'ON' : 'OFF'}
            </span>
            <span className={panel.statNote}>{s.websiteOnline ? 'LOTUS is open to members' : 'Members see the maintenance page'}</span>
          </Link>
        </section>
      )}

      <section className={panel.card} aria-labelledby="recent-activity">
        <h2 id="recent-activity" className={panel.cardTitle}>
          Recent administrative activity
          <Link href="/admin/audit-logs">View all</Link>
        </h2>
        {activity.loading && !activity.data && <Loading lines={3} />}
        {activity.error && <ErrorState message={activity.error} onRetry={activity.reload} />}
        {activity.data && activity.data.entries.length === 0 && <p className={ui.hint}>No administrative actions recorded yet.</p>}
        {activity.data && activity.data.entries.length > 0 && (
          <ul className={panel.activity}>
            {activity.data.entries.slice(0, 8).map((e) => (
              <li key={e.id}>
                <span>
                  <b>{auditLabel(e)}</b>
                  <br />
                  <small>
                    by {e.actor ? `@${e.actor.username}` : 'SQL editor / system'}
                    {auditNote(e) ? ` · “${auditNote(e)}”` : ''}
                  </small>
                </span>
                <time dateTime={e.createdAt}>{when(e.createdAt)}</time>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
