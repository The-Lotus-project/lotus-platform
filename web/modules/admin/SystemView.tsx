import Link from 'next/link';
import panel from './panel.module.css';

export interface SystemStatus {
  checkedAt: string;
  database: { ok: boolean; ms: number; error: string | null };
  auth: { ok: boolean; ms: number; error: string | null };
  storage: { ok: boolean; ms: number; error: string | null };
  vercel: { env: string; url: string; branch: string; commit: string; message: string; region: string } | null;
  config: { name: string; set: boolean; purpose: string; required: boolean }[];
  cronLast: { at: string; report: Record<string, number> } | null;
  cronUpdatedAt: string | null;
}

const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' IST';

function Check({ label, c }: { label: string; c: { ok: boolean; ms: number; error: string | null } }) {
  return (
    <div className={panel.stat}>
      <span className={panel.statLabel}>{label}</span>
      <span className={`${panel.statValue} ${panel.status}`}>
        <i className={`${panel.dot} ${c.ok ? '' : panel.dotOff}`} aria-hidden /> {c.ok ? 'OK' : 'Problem'}
      </span>
      <span className={panel.statNote}>{c.ok ? `Answered in ${c.ms} ms` : `Error: ${c.error ?? 'unknown'}`}</span>
    </div>
  );
}

/** System & Infrastructure (section 10). Rendered on the server from live checks. */
export default function SystemView({ status: s }: { status: SystemStatus }) {
  const missing = s.config.filter((c) => c.required && !c.set);
  return (
    <div className={panel.page}>
      <header className={panel.pageHead}>
        <div>
          <h1>System & Infrastructure</h1>
          <p>Live checks made when this page opened ({when(s.checkedAt)}). Reload the page to check again.</p>
        </div>
      </header>

      <section className={panel.stats} aria-label="Service checks">
        <Check label="Supabase database" c={s.database} />
        <Check label="Supabase Auth" c={s.auth} />
        <Check label="Supabase Storage" c={s.storage} />
        <div className={panel.stat}>
          <span className={panel.statLabel}>Settings</span>
          <span className={`${panel.statValue} ${panel.status}`}>
            <i className={`${panel.dot} ${missing.length ? panel.dotOff : ''}`} aria-hidden /> {missing.length ? `${missing.length} missing` : 'Complete'}
          </span>
          <span className={panel.statNote}>Required settings on this deployment</span>
        </div>
      </section>

      <section className={panel.card} aria-labelledby="deploy">
        <h2 id="deploy" className={panel.cardTitle}>
          Vercel deployment
        </h2>
        {s.vercel ? (
          <div className={panel.settingRows}>
            <div className={panel.settingRow}>
              <span>Environment</span>
              <span>{s.vercel.env === 'production' ? 'Production (live website)' : s.vercel.env === 'preview' ? 'Preview' : s.vercel.env || 'Unknown'}</span>
            </div>
            <div className={panel.settingRow}>
              <span>Branch and commit</span>
              <span>
                {s.vercel.branch || '—'} · {s.vercel.commit || '—'}
                {s.vercel.message && <small className={panel.rowNote}>{s.vercel.message}</small>}
              </span>
            </div>
            <div className={panel.settingRow}>
              <span>Region</span>
              <span>{s.vercel.region || 'Not reported'}</span>
            </div>
            <div className={panel.settingRow}>
              <span>Plan limits to watch</span>
              <span>Hobby plan: scheduled jobs run at most once a day; usage limits apply to functions and bandwidth (Vercel → Usage).</span>
            </div>
          </div>
        ) : (
          <p className={panel.lockNote}>This copy of LOTUS is not running on Vercel (for example a local test), so there is no deployment to report.</p>
        )}
      </section>

      <section className={panel.card} aria-labelledby="config">
        <h2 id="config" className={panel.cardTitle}>
          Configuration
        </h2>
        <div className={panel.tableWrap}>
          <table className={panel.table}>
            <thead>
              <tr>
                <th>Setting</th>
                <th>Used for</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {s.config.map((c) => (
                <tr key={c.name}>
                  <td>
                    <code>{c.name}</code>
                  </td>
                  <td>{c.purpose}</td>
                  <td>
                    {c.set ? (
                      <span className={panel.pill}>Set</span>
                    ) : (
                      <span className={`${panel.pill} ${c.required ? panel.pillOff : panel.pillGrey}`}>{c.required ? 'Missing' : 'Not set (optional)'}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={panel.rowNote} style={{ marginTop: '1.2rem' }}>
          Only whether each setting exists is shown. Values are never sent to this page. Change them in Vercel → Project → Settings → Environment Variables, then redeploy.
        </p>
      </section>

      <section className={panel.card} aria-labelledby="cron">
        <h2 id="cron" className={panel.cardTitle}>
          Scheduled jobs
        </h2>
        <div className={panel.settingRows}>
          <div className={panel.settingRow}>
            <span>Daily cleanup</span>
            <span>
              Every day at 03:17 UTC (08:47 IST): removes expired stories and files nobody uses.
              <small className={panel.rowNote}>
                {s.cronLast
                  ? `Last run ${when(s.cronLast.at)}: ${s.cronLast.report.storiesDeleted ?? 0} expired stories removed.`
                  : 'No run recorded yet. Runs are recorded from this update on.'}
              </small>
            </span>
          </div>
        </div>
      </section>

      <section className={panel.card} aria-labelledby="ext">
        <h2 id="ext" className={panel.cardTitle}>
          Not connected yet
        </h2>
        <ul className={panel.depList}>
          <li>Application errors and system logs: kept by Vercel (Project → Logs) and Supabase (Logs). Showing them here needs a Vercel access token and a log or error service, which LOTUS does not have yet.</li>
          <li>Performance monitoring: Vercel Speed Insights can be turned on for the project; LOTUS does not read it yet.</li>
          <li>
            Database size and file storage: see <Link href="/admin/database">Database & Backup</Link>.
          </li>
        </ul>
      </section>
    </div>
  );
}
