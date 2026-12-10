'use client';

import { useState } from 'react';
import { ErrorState, Loading } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import { adminSections, type GrowthDay } from '@/lib/lotus/adminSections';
import panel from './panel.module.css';

const SERIES: { key: keyof Omit<GrowthDay, 'day'>; label: string }[] = [
  { key: 'newMembers', label: 'New members' },
  { key: 'posts', label: 'Posts' },
  { key: 'reels', label: 'Reels' },
  { key: 'comments', label: 'Comments' },
  { key: 'reactions', label: 'Reactions' },
  { key: 'communities', label: 'New communities' },
];
const RANGES = [7, 30, 90, 365];
const short = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

function Bars({ days, k, label }: { days: GrowthDay[]; k: keyof Omit<GrowthDay, 'day'>; label: string }) {
  const max = Math.max(1, ...days.map((d) => d[k]));
  const total = days.reduce((t, d) => t + d[k], 0);
  return (
    <div className={panel.card}>
      <h3 className={panel.cardTitle} style={{ fontSize: '1.5rem' }}>
        {label}
        <span>{total.toLocaleString()}</span>
      </h3>
      <div className={panel.chart} role="img" aria-label={`${label}: ${total} in ${days.length} days`}>
        {days.map((d) => (
          <span key={d.day} style={{ height: `${(d[k] / max) * 100}%` }} title={`${short(d.day)}: ${d[k]}`} />
        ))}
      </div>
      {days.length > 0 && (
        <div className={panel.chartAxis}>
          <span>{short(days[0].day)}</span>
          <span>{short(days[days.length - 1].day)}</span>
        </div>
      )}
    </div>
  );
}

/** Reports & Analytics (section 11): daily counts from the database, exportable as CSV. */
export default function ReportsView() {
  const [range, setRange] = useState(30);
  const growth = useLoad(() => adminSections.growth(range), [range]);
  const overview = useLoad(() => adminSections.overview(), []);
  const days = growth.data ?? [];

  const exportCsv = () => {
    const rows = [['day', ...SERIES.map((s) => s.key)], ...days.map((d) => [d.day, ...SERIES.map((s) => String(d[s.key]))])];
    const blob = new Blob([rows.map((r) => r.join(',')).join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `lotus-report-${range}-days-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const o = overview.data;
  return (
    <div className={panel.page}>
      <header className={panel.pageHead}>
        <div>
          <h1>Reports & Analytics</h1>
          <p>Member growth and activity per day, counted from the LOTUS database.</p>
        </div>
        <div className={panel.formActions}>
          <div className={ui.tabs} role="group" aria-label="Period">
            {RANGES.map((r) => (
              <button key={r} type="button" className={`${ui.tab} ${range === r ? ui.tabOn : ''}`} aria-pressed={range === r} onClick={() => setRange(r)}>
                {r} days
              </button>
            ))}
          </div>
          <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={exportCsv} disabled={!days.length}>
            Export CSV
          </button>
        </div>
      </header>

      {o && (
        <section className={panel.stats} aria-label="Active users">
          <div className={panel.stat}>
            <span className={panel.statLabel}>Daily active members</span>
            <span className={panel.statValue}>{o.activeToday.toLocaleString()}</span>
            <span className={panel.statNote}>Signed in during the last 24 hours</span>
          </div>
          <div className={panel.stat}>
            <span className={panel.statLabel}>Monthly active members</span>
            <span className={panel.statValue}>{o.activeMembers.toLocaleString()}</span>
            <span className={panel.statNote}>Signed in during the last 30 days</span>
          </div>
          <div className={panel.stat}>
            <span className={panel.statLabel}>Communities</span>
            <span className={panel.statValue}>{o.totalCommunities.toLocaleString()}</span>
            <span className={panel.statNote}>{o.superCommunities} Super Communit{o.superCommunities === 1 ? 'y' : 'ies'}</span>
          </div>
        </section>
      )}

      {growth.loading && !growth.data && (
        <div className={panel.card}>
          <Loading lines={4} />
        </div>
      )}
      {growth.error && <ErrorState message={growth.error} onRetry={growth.reload} />}
      {days.length > 0 && (
        <section className={panel.grid2}>
          {SERIES.map((s) => (
            <Bars key={s.key} days={days} k={s.key} label={s.label} />
          ))}
        </section>
      )}

      <section className={panel.card} aria-labelledby="not-yet">
        <h2 id="not-yet" className={panel.cardTitle}>
          Not measured yet
        </h2>
        <ul className={panel.depList}>
          <li>Website traffic (visits, page views): needs Vercel Web Analytics turned on for the project. Its Hobby plan includes a limited number of events per month.</li>
          <li>Advertisement performance (views, clicks): arrives with Revenue & Monetization (stage 3), which adds ad impression and click tracking.</li>
          <li>Daily active members counts the last sign-in of each account. A member who stays signed in for days without signing in again is counted on the day they signed in.</li>
        </ul>
      </section>
    </div>
  );
}
