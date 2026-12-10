'use client';

import Link from 'next/link';
import type { SVGProps } from 'react';
import { ArticleIcon, ChartIcon, CheckCircleIcon, FlagIcon, GlobeIcon, ReelsIcon, TeamIcon, UserIcon, UserPlusIcon, UsersIcon } from '@/components/app/AppIcons';
import { adminSections, FREE_PLAN, formatBytes } from '@/lib/lotus/adminSections';
import { useSession } from '@/components/app/SessionProvider';
import { ErrorState, Loading } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import { auditLabel, auditNote } from './auditLabels';
import panel from './panel.module.css';

const n = (v: number) => v.toLocaleString();
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** Admin Dashboard: real figures from the database (admin_overview), alerts derived from them, and the latest audit entries. */
export default function DashboardView() {
  const { api } = useSession();
  const stats = useLoad(() => adminSections.overview(), []);
  const activity = useLoad(() => api.listAuditLog(null), [api]);
  const s = stats.data;

  const alerts: { text: string; href: string }[] = [];
  if (s) {
    if (!s.websiteOnline) alerts.push({ text: 'The website is OFF. Members see the maintenance page.', href: '/admin/maintenance' });
    if (s.openReports) alerts.push({ text: `${n(s.openReports)} reported item${s.openReports === 1 ? '' : 's'} waiting for review.`, href: '/admin/content' });
    if (s.pendingApprovals) alerts.push({ text: `${n(s.pendingApprovals)} Content Creator application${s.pendingApprovals === 1 ? '' : 's'} waiting.`, href: '/admin/creator-applications' });
    if (s.newFeedback) alerts.push({ text: `${n(s.newFeedback)} new support message${s.newFeedback === 1 ? '' : 's'}.`, href: '/admin/support' });
    if (s.databaseBytes > FREE_PLAN.databaseBytes * 0.8) alerts.push({ text: 'The database is above 80% of the Supabase Free plan limit.', href: '/admin/database' });
    if (s.storageBytes > FREE_PLAN.storageBytes * 0.8) alerts.push({ text: 'File storage is above 80% of the Supabase Free plan limit.', href: '/admin/database' });
  }

  const tiles: { href: string; Icon: (p: SVGProps<SVGSVGElement>) => React.ReactNode; label: string; value: string; note: string }[] = s
    ? [
        { href: '/admin/members', Icon: UsersIcon, label: 'Total Members', value: n(s.totalMembers), note: s.suspendedMembers ? `${n(s.suspendedMembers)} suspended` : 'Every LOTUS account' },
        { href: '/admin/members', Icon: UserIcon, label: 'Active Members', value: n(s.activeMembers), note: `Signed in during the last 30 days · ${n(s.activeToday)} today` },
        { href: '/admin/reports', Icon: UserPlusIcon, label: 'New Registrations', value: n(s.newMembers7d), note: `Last 7 days · ${n(s.newMembers30d)} in 30 days` },
        { href: '/admin/content', Icon: ArticleIcon, label: 'Total Posts', value: n(s.totalPosts), note: s.hiddenPosts ? `${n(s.hiddenPosts)} hidden by moderators` : 'Main feed posts' },
        { href: '/admin/content', Icon: ReelsIcon, label: 'Total Reels', value: n(s.totalReels), note: 'Published reels' },
        { href: '/admin/communities', Icon: TeamIcon, label: 'Total Communities', value: n(s.totalCommunities), note: 'Including sub-communities' },
        { href: '/admin/communities', Icon: TeamIcon, label: 'Super Communities', value: n(s.superCommunities), note: 'Communities with communities grouped under them' },
        { href: '/admin/creator-applications', Icon: CheckCircleIcon, label: 'Pending Approvals', value: n(s.pendingApprovals), note: 'Content Creator applications' },
        { href: '/admin/content', Icon: FlagIcon, label: 'Reported Content', value: n(s.openReports), note: 'Open or under review' },
      ]
    : [];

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
        <>
          <section className={panel.stats} aria-label="Key figures">
            {tiles.map(({ href, Icon, label, value, note }) => (
              <Link key={label} href={href} className={panel.stat}>
                <span className={panel.statLabel}>
                  <Icon /> {label}
                </span>
                <span className={panel.statValue}>{value}</span>
                <span className={panel.statNote}>{note}</span>
              </Link>
            ))}
            <Link href="/admin/maintenance" className={panel.stat}>
              <span className={panel.statLabel}>
                <GlobeIcon /> Website Status
              </span>
              <span className={`${panel.statValue} ${panel.status}`}>
                <i className={`${panel.dot} ${s.websiteOnline ? '' : panel.dotOff}`} aria-hidden />
                {s.websiteOnline ? 'ON' : 'OFF'}
              </span>
              <span className={panel.statNote}>{s.websiteOnline ? 'LOTUS is open to members' : 'Members see the maintenance page'}</span>
            </Link>
            <Link href="/admin/system" className={panel.stat}>
              <span className={panel.statLabel}>
                <CheckCircleIcon /> System Health
              </span>
              <span className={`${panel.statValue} ${panel.status}`}>
                <i className={panel.dot} aria-hidden /> OK
              </span>
              <span className={panel.statNote}>
                Database answered · {formatBytes(s.databaseBytes)} of {formatBytes(FREE_PLAN.databaseBytes)} used
              </span>
            </Link>
            <Link href="/admin/reports" className={panel.stat}>
              <span className={panel.statLabel}>
                <ChartIcon /> Website Traffic
              </span>
              <span className={panel.statValue}>—</span>
              <span className={panel.statNote}>Not connected: turn on Vercel Web Analytics to count visits.</span>
            </Link>
          </section>

          <section className={panel.card} aria-labelledby="alerts">
            <h2 id="alerts" className={panel.cardTitle}>
              Important alerts
            </h2>
            {alerts.length === 0 ? (
              <p className={ui.hint}>Nothing needs attention right now.</p>
            ) : (
              <ul className={panel.activity}>
                {alerts.map((a) => (
                  <li key={a.text}>
                    <span>{a.text}</span>
                    <Link href={a.href} className={panel.alertLink}>
                      Open
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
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
