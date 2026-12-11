'use client';

import { useState } from 'react';
import { useSession } from '@/components/app/SessionProvider';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import { ALLOCATION_PARTS, decideAllocationRule, listAllocationRules, proposeAllocationRule, type AllocationPart, type AllocationRule } from '@/lib/lotus/revenueApi';
import panel from '../panel.module.css';
import { errText, fmtDate, today } from './format';

const PARTS = Object.keys(ALLOCATION_PARTS) as AllocationPart[];
const STATUS: Record<AllocationRule['status'], string> = { proposed: 'Waiting for approval', approved: 'Approved', rejected: 'Rejected', superseded: 'Replaced' };
const EMPTY = Object.fromEntries(PARTS.map((p) => [p, 0])) as Record<AllocationPart, number>;

/**
 * Development Fund, Founder Compensation and Reserve Fund: how verified net revenue is planned to be split.
 * Percentages are never built in: a finance manager proposes, a Super Admin approves.
 */
export function AllocationTab({ canManage, isSuper }: { canManage: boolean; isSuper: boolean }) {
  const { notify } = useSession();
  const rules = useLoad(listAllocationRules, []);
  const [pct, setPct] = useState<Record<AllocationPart, number>>(EMPTY);
  const [from, setFrom] = useState(today().slice(0, 8) + '01');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const total = PARTS.reduce((a, p) => a + (pct[p] || 0), 0);
  const current = (rules.data ?? []).find((r) => r.status === 'approved');

  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      notify(ok);
      rules.reload();
      return true;
    } catch (e) {
      notify(errText(e), 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <section className={panel.card}>
        <h2 className={panel.cardTitle}>Current rule</h2>
        {rules.loading && <Loading lines={2} />}
        {rules.error && <ErrorState message={rules.error} onRetry={rules.reload} />}
        {rules.data && !current && <EmptyState title="No approved rule" text="Until a rule is approved, no allocation is shown. Revenue is never treated as personal income automatically." />}
        {current && <RuleTable rule={current} />}
      </section>

      {canManage && (
        <section className={panel.card}>
          <h2 className={panel.cardTitle}>Propose a rule</h2>
          <div className={ui.formGrid}>
            {PARTS.map((p) => (
              <label key={p} className={ui.field}>
                <span className={ui.label}>{ALLOCATION_PARTS[p]} (%)</span>
                <input className={ui.input} type="number" min={0} max={100} step="0.5" value={pct[p] || ''} onChange={(e) => setPct((c) => ({ ...c, [p]: Number(e.target.value) }))} />
              </label>
            ))}
            <label className={ui.field}>
              <span className={ui.label}>Applies from</span>
              <input className={ui.input} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label className={`${ui.field} ${ui.full}`}>
              <span className={ui.label}>Why (optional)</span>
              <input className={ui.input} value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} />
            </label>
          </div>
          <div className={ui.spread} style={{ marginTop: '1.2rem' }}>
            <b style={{ color: total === 100 ? undefined : 'var(--danger)' }}>Total: {total}% {total === 100 ? '' : '(must be 100%)'}</b>
            <button
              type="button"
              className={`${ui.btn} ${ui.btnSm}`}
              disabled={busy || total !== 100}
              onClick={async () => {
                if (await run(() => proposeAllocationRule(from, pct, notes), 'Rule proposed. A Super Admin needs to approve it.')) {
                  setPct(EMPTY);
                  setNotes('');
                }
              }}
            >
              Propose
            </button>
          </div>
        </section>
      )}

      <section className={panel.card}>
        <h2 className={panel.cardTitle}>History</h2>
        {(rules.data ?? []).filter((r) => r !== current).length === 0 && <p className={ui.muted}>No other rules.</p>}
        {(rules.data ?? [])
          .filter((r) => r !== current)
          .map((r) => (
            <div key={r.id} style={{ borderTop: '1px solid var(--line)', paddingTop: '1.2rem', marginTop: '1.2rem' }}>
              <RuleTable rule={r} />
              {r.status === 'proposed' && isSuper && (
                <div className={panel.formActions} style={{ marginTop: '0.8rem' }}>
                  <button
                    type="button"
                    className={`${ui.btn} ${ui.btnSm}`}
                    disabled={busy}
                    onClick={() => window.confirm('Approve this allocation rule? It replaces the current rule from its start date.') && run(() => decideAllocationRule(r.id, true), 'Rule approved.')}
                  >
                    Approve
                  </button>
                  <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} disabled={busy} onClick={() => run(() => decideAllocationRule(r.id, false), 'Rule rejected.')}>
                    Reject
                  </button>
                </div>
              )}
            </div>
          ))}
      </section>
    </>
  );
}

function RuleTable({ rule }: { rule: AllocationRule }) {
  return (
    <>
      <p className={panel.rowNote}>
        <span className={`${panel.pill} ${rule.status === 'approved' ? '' : rule.status === 'proposed' ? panel.pillBrand : panel.pillGrey}`}>{STATUS[rule.status]}</span> From{' '}
        {fmtDate(rule.effectiveFrom)}
        {rule.notes ? ` · ${rule.notes}` : ''}
      </p>
      <div className={panel.tableWrap}>
        <table className={panel.table}>
          <tbody>
            <tr>
              {PARTS.map((p) => (
                <td key={p}>
                  <small className={panel.rowNote}>{ALLOCATION_PARTS[p]}</small>
                  <b>{rule.pct[p]}%</b>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </>
  );
}
