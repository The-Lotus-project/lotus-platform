'use client';

import { useState } from 'react';
import { useSession } from '@/components/app/SessionProvider';
import { ErrorState, Loading } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import { adminSections, FREE_PLAN, formatBytes, type BackupRecord } from '@/lib/lotus/adminSections';
import { useAdminRole } from './AdminShell';
import panel from './panel.module.css';

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const pct = (a: number, b: number) => Math.min(100, Math.round((a / b) * 1000) / 10);
const RESULT: Record<BackupRecord['result'], string> = { complete: 'Complete (restore test passed)', partial: 'Partial', failed: 'Failed' };

function Meter({ used, limit, label }: { used: number; limit: number; label: string }) {
  const p = pct(used, limit);
  return (
    <div>
      <b>{label}</b>
      <div className={panel.meter} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={p} aria-label={label}>
        <i style={{ width: `${Math.max(p, 0.5)}%` }} />
      </div>
      <small className={ui.muted}>
        {formatBytes(used)} of {formatBytes(limit)} ({p}%) on the Supabase Free plan
      </small>
    </div>
  );
}

/** Database & Backup (section 9): real sizes and row counts, and the record of verified backups. */
export default function DatabaseView() {
  const { notify } = useSession();
  const role = useAdminRole();
  const status = useLoad(() => adminSections.databaseStatus(), []);
  const backups = useLoad(() => adminSections.listBackups(), []);
  const [form, setForm] = useState({ name: '', at: '', result: 'complete' as BackupRecord['result'], notes: '' });
  const [busy, setBusy] = useState(false);
  const s = status.data;
  const storage = s ? s.buckets.reduce((t, b) => t + b.bytes, 0) : 0;

  const record = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.at) return;
    setBusy(true);
    try {
      await adminSections.recordBackup(form.name.trim(), new Date(form.at).toISOString(), form.result, form.notes.trim());
      setForm({ name: '', at: '', result: 'complete', notes: '' });
      backups.reload();
      notify('Backup recorded.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'The backup could not be recorded.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = () => {
    if (!s) return;
    const rows = [['table', 'rows', 'bytes'], ...s.tables.map((t) => [t.name, String(t.rows), String(t.bytes)])];
    const blob = new Blob([rows.map((r) => r.join(',')).join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `lotus-database-status-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const latest = backups.data?.[0];

  return (
    <div className={panel.page}>
      <header className={panel.pageHead}>
        <div>
          <h1>Database & Backup</h1>
          <p>Database size, storage use, every table&apos;s row count, and the history of verified backups.</p>
        </div>
        <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => (status.reload(), backups.reload())}>
          Refresh
        </button>
      </header>

      {status.loading && !s && (
        <div className={panel.card}>
          <Loading lines={4} />
        </div>
      )}
      {status.error && <ErrorState message={status.error} onRetry={status.reload} />}
      {s && (
        <section className={panel.grid2}>
          <div className={panel.card}>
            <h2 className={panel.cardTitle}>Database</h2>
            <Meter used={s.databaseBytes} limit={FREE_PLAN.databaseBytes} label="Database size" />
            <p className={ui.hint} style={{ marginTop: '1.2rem' }}>
              PostgreSQL {s.postgresVersion} · {s.tables.length} tables · {s.authUsers} sign-in accounts · checked {when(s.checkedAt)}
            </p>
          </div>
          <div className={panel.card}>
            <h2 className={panel.cardTitle}>File storage</h2>
            <Meter used={storage} limit={FREE_PLAN.storageBytes} label="Uploaded files" />
            <p className={ui.hint} style={{ marginTop: '1.2rem' }}>
              {s.buckets.map((b) => `${b.id}: ${b.files} file${b.files === 1 ? '' : 's'}, ${formatBytes(b.bytes)}`).join(' · ') || 'No storage buckets.'}
            </p>
          </div>
        </section>
      )}

      <section className={panel.card} aria-labelledby="backups">
        <h2 id="backups" className={panel.cardTitle}>
          Backup history
        </h2>
        <p className={ui.hint} style={{ marginBottom: '1.2rem' }}>
          Full backups are made with the LOTUS backup kit on your computer, which also runs a restore test. The website cannot see your computer, so a backup appears here only after a Super Admin records it from the kit&apos;s report. The Supabase Free plan has no downloadable automatic backups.
        </p>
        {latest ? (
          <p style={{ marginBottom: '1.2rem' }}>
            Latest recorded: <b>{latest.backupName}</b>, {when(latest.backupAt)}:{' '}
            <span className={`${panel.pill} ${latest.result === 'complete' ? '' : panel.pillOff}`}>{RESULT[latest.result]}</span>
          </p>
        ) : (
          !backups.loading && <p className={panel.lockNote}>No backup has been recorded here yet.</p>
        )}
        {backups.error && <ErrorState message={backups.error} onRetry={backups.reload} />}
        {backups.data && backups.data.length > 0 && (
          <div className={panel.tableWrap}>
            <table className={panel.table}>
              <thead>
                <tr>
                  <th>Backup</th>
                  <th>Made</th>
                  <th>Result</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {backups.data.map((b) => (
                  <tr key={b.id}>
                    <td>{b.backupName}</td>
                    <td>{when(b.backupAt)}</td>
                    <td>{RESULT[b.result]}</td>
                    <td>{b.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {role === 'super_admin' && (
          <form onSubmit={record} style={{ marginTop: '2rem' }}>
            <h3 className={panel.cardTitle} style={{ fontSize: '1.5rem' }}>
              Record a backup from the kit&apos;s report
            </h3>
            <div className={panel.grid2}>
              <div className={panel.formRow}>
                <label htmlFor="bk-name">Backup file name</label>
                <input id="bk-name" className={ui.input} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="LOTUS_FULL_BACKUP_20261210_0930.zip" required minLength={3} maxLength={200} />
              </div>
              <div className={panel.formRow}>
                <label htmlFor="bk-at">Made at</label>
                <input id="bk-at" type="datetime-local" className={ui.input} value={form.at} onChange={(e) => setForm({ ...form, at: e.target.value })} required />
              </div>
              <div className={panel.formRow}>
                <label htmlFor="bk-result">Result in the report</label>
                <select id="bk-result" className={ui.select} value={form.result} onChange={(e) => setForm({ ...form, result: e.target.value as BackupRecord['result'] })}>
                  <option value="complete">COMPLETE (restore test passed)</option>
                  <option value="partial">PARTIAL</option>
                  <option value="failed">FAILED</option>
                </select>
              </div>
              <div className={panel.formRow}>
                <label htmlFor="bk-notes">Notes (optional)</label>
                <input id="bk-notes" className={ui.input} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="e.g. restore test 254/254 rows" maxLength={1000} />
              </div>
            </div>
            <button type="submit" className={`${ui.btn} ${ui.btnSm}`} disabled={busy}>
              {busy ? 'Saving…' : 'Record backup'}
            </button>
          </form>
        )}
        <p className={ui.hint} style={{ marginTop: '1.2rem' }}>
          Restoring is never done from the website. Follow RESTORE_GUIDE.md from the backup kit, with a Super Admin present.
        </p>
      </section>

      {s && (
        <section className={panel.card} aria-labelledby="tables">
          <h2 id="tables" className={panel.cardTitle}>
            Tables
            <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={exportCsv}>
              Export CSV
            </button>
          </h2>
          <div className={panel.tableWrap}>
            <table className={panel.table}>
              <thead>
                <tr>
                  <th>Table</th>
                  <th className={panel.num}>Rows</th>
                  <th className={panel.num}>Size</th>
                </tr>
              </thead>
              <tbody>
                {s.tables.map((t) => (
                  <tr key={t.name}>
                    <td>{t.name}</td>
                    <td className={panel.num}>{t.rows.toLocaleString()}</td>
                    <td className={panel.num}>{formatBytes(t.bytes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
