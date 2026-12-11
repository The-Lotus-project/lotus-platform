'use client';

import { useState } from 'react';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import {
  categoryLabel,
  downloadCsv,
  ENTRY_KINDS,
  EXPENSE_CATEGORIES,
  listCampaigns,
  listFinanceEntries,
  recordFinanceEntry,
  REVENUE_SOURCES,
  verifyFinanceEntry,
  voidFinanceEntry,
  type EntryInput,
  type EntryKind,
  type FinanceEntry,
} from '@/lib/lotus/revenueApi';
import panel from '../panel.module.css';
import { usePeriod } from './RevenueView';
import { errText, fmtDate, inr, today } from './format';
import css from './revenue.module.css';

const STATUS_LABEL: Record<FinanceEntry['status'], string> = { recorded: 'Not verified', verified: 'Verified', void: 'Void' };

/** Transactions & Payments, Invoices & Refunds, Company Expenses: one ledger, never edited, only verified or voided. */
export function RecordsTab({ canManage }: { canManage: boolean }) {
  const { notify } = useSession();
  const { range, picker } = usePeriod('fy');
  const [kind, setKind] = useState<EntryKind | 'all'>('all');
  const list = useLoad(() => listFinanceEntries({ ...range, kind }), [range.from, range.to, kind]);
  const [adding, setAdding] = useState<EntryKind | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const rows = list.data ?? [];

  const act = async (id: string, fn: () => Promise<void>, ok: string) => {
    setBusy(id);
    try {
      await fn();
      notify(ok);
      list.reload();
    } catch (e) {
      notify(errText(e), 'error');
    } finally {
      setBusy(null);
    }
  };
  const verify = (e: FinanceEntry) =>
    window.confirm(`Verify ${inr(e.amount)} (${e.description})?\n\nOnly verify after checking it against the bank or payment provider statement.`) &&
    act(e.id, () => verifyFinanceEntry(e.id), 'Entry verified.');
  const voidIt = (e: FinanceEntry) => {
    const reason = window.prompt(`Why is this entry void? (${inr(e.amount)}, ${e.description})\nThe entry stays in the records, marked void.`);
    if (reason?.trim()) void act(e.id, () => voidFinanceEntry(e.id, reason), 'Entry voided.');
  };

  const exportCsv = () =>
    downloadCsv(`lotus-records-${range.from}-to-${range.to}.csv`, [
      ['Date', 'Type', 'Category', 'Amount (INR)', 'Description', 'Counterparty', 'Reference', 'Status', 'Void reason'],
      ...rows.map((e) => [e.date, ENTRY_KINDS[e.kind], categoryLabel(e.kind, e.category), e.amount.toFixed(2), e.description, e.counterparty, e.reference, STATUS_LABEL[e.status], e.voidReason ?? '']),
    ]);

  return (
    <>
      <section className={panel.card}>
        <div className={ui.spread}>
          {picker}
          <div className={panel.toolbar}>
            <select className={ui.select} style={{ width: 'auto' }} value={kind} onChange={(e) => setKind(e.target.value as EntryKind | 'all')} aria-label="Type">
              <option value="all">All types</option>
              {Object.entries(ENTRY_KINDS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
            <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={exportCsv} disabled={!rows.length}>
              Download CSV
            </button>
          </div>
        </div>
        {canManage && (
          <div className={panel.formActions} style={{ marginTop: '1.2rem', flexWrap: 'wrap' }}>
            <button type="button" className={`${ui.btn} ${ui.btnSm}`} onClick={() => setAdding('revenue')}>
              Record revenue
            </button>
            <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => setAdding('expense')}>
              Record expense
            </button>
            <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => setAdding('refund')}>
              Record refund
            </button>
            <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => setAdding('tax')}>
              Record tax
            </button>
            <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => setAdding('gateway_fee')}>
              Record gateway fee
            </button>
          </div>
        )}
      </section>

      <section className={panel.card}>
        {list.loading && <Loading lines={4} />}
        {list.error && <ErrorState message={list.error} onRetry={list.reload} />}
        {!list.loading && !list.error && rows.length === 0 && (
          <EmptyState title="No records in this period" text="LOTUS takes no payments yet, so nothing appears here on its own. Finance managers record money received or spent, then verify it." />
        )}
        {rows.length > 0 && (
          <div className={panel.tableWrap}>
            <table className={panel.table}>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Entry</th>
                  <th className={panel.num}>Amount</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.id} className={e.status === 'void' ? css.void : ''}>
                    <td>{fmtDate(e.date)}</td>
                    <td>
                      <b>{e.description}</b>
                      <small className={panel.rowNote}>
                        {[ENTRY_KINDS[e.kind], categoryLabel(e.kind, e.category), e.counterparty, e.reference && `Ref ${e.reference}`, e.voidReason && `Void: ${e.voidReason}`].filter(Boolean).join(' · ')}
                      </small>
                    </td>
                    <td className={`${panel.num} ${e.kind === 'revenue' ? '' : css.minus}`}>
                      {e.kind === 'revenue' ? '' : '− '}
                      {inr(e.amount)}
                    </td>
                    <td>
                      <span className={`${panel.pill} ${e.status === 'verified' ? '' : e.status === 'void' ? panel.pillGrey : panel.pillOff}`}>{STATUS_LABEL[e.status]}</span>
                    </td>
                    <td>
                      {canManage && e.status !== 'void' && (
                        <span className={panel.formActions} style={{ justifyContent: 'flex-end' }}>
                          {e.status === 'recorded' && (
                            <button type="button" className={`${ui.btn} ${ui.btnSm}`} disabled={busy === e.id} onClick={() => verify(e)}>
                              Verify
                            </button>
                          )}
                          <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} disabled={busy === e.id} onClick={() => voidIt(e)}>
                            Void
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className={ui.hint}>Records cannot be edited or deleted. To correct one, void it with a reason and record the right amount. Every change is in the Activity &amp; Audit Logs.</p>
      </section>

      {adding && <EntryForm kind={adding} onClose={() => setAdding(null)} onSaved={() => (setAdding(null), list.reload())} />}
    </>
  );
}

const TITLES: Record<EntryKind, string> = {
  revenue: 'Record revenue',
  expense: 'Record expense',
  refund: 'Record refund',
  tax: 'Record tax',
  gateway_fee: 'Record payment gateway fee',
};

function EntryForm({ kind, onClose, onSaved }: { kind: EntryKind; onClose: () => void; onSaved: () => void }) {
  const { notify } = useSession();
  const categories: Record<string, string> | null = kind === 'revenue' ? REVENUE_SOURCES : kind === 'expense' ? EXPENSE_CATEGORIES : null;
  const campaigns = useLoad(() => (kind === 'revenue' || kind === 'refund' ? listCampaigns().catch(() => []) : Promise.resolve([])), [kind]);
  const [f, setF] = useState<EntryInput>({
    kind,
    category: categories ? Object.keys(categories)[0]! : kind === 'tax' ? 'GST' : kind === 'gateway_fee' ? '' : 'advertising',
    amount: 0,
    date: today(),
    description: '',
    reference: '',
    counterparty: '',
    campaignId: null,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof EntryInput>(k: K, v: EntryInput[K]) => setF((cur) => ({ ...cur, [k]: v }));

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await recordFinanceEntry({ ...f, category: f.category.trim() || 'other' });
      notify('Recorded. It counts in the figures once a finance manager verifies it.');
      onSaved();
    } catch (e) {
      setError(errText(e));
      setBusy(false);
    }
  };

  return (
    <Modal
      title={TITLES[kind]}
      onClose={onClose}
      wide
      footer={
        <>
          <button type="button" className={ui.btnGhost} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={ui.btn} onClick={save} disabled={busy || !(f.amount > 0) || f.description.trim().length < 2}>
            {busy ? 'Saving…' : 'Record'}
          </button>
        </>
      }
    >
      <div className={ui.formGrid}>
        <label className={ui.field}>
          <span className={ui.label}>{kind === 'revenue' ? 'Source' : kind === 'expense' ? 'Category' : kind === 'gateway_fee' ? 'Provider' : kind === 'tax' ? 'Tax' : 'Refunded from'}</span>
          {categories ? (
            <select className={ui.select} value={f.category} onChange={(e) => set('category', e.target.value)}>
              {Object.entries(categories).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          ) : (
            <input className={ui.input} value={f.category} maxLength={40} onChange={(e) => set('category', e.target.value)} placeholder={kind === 'gateway_fee' ? 'e.g. Razorpay' : kind === 'tax' ? 'e.g. GST' : 'e.g. advertising'} />
          )}
        </label>
        <label className={ui.field}>
          <span className={ui.label}>Amount (₹)</span>
          <input className={ui.input} type="number" min={0.01} step="0.01" value={f.amount || ''} onChange={(e) => set('amount', Number(e.target.value))} />
        </label>
        <label className={ui.field}>
          <span className={ui.label}>Date</span>
          <input className={ui.input} type="date" value={f.date} max={today()} onChange={(e) => set('date', e.target.value)} />
        </label>
        <label className={ui.field}>
          <span className={ui.label}>{kind === 'expense' ? 'Paid to' : 'From / to'}</span>
          <input className={ui.input} value={f.counterparty} maxLength={120} onChange={(e) => set('counterparty', e.target.value)} />
        </label>
        <label className={`${ui.field} ${ui.full}`}>
          <span className={ui.label}>Description</span>
          <input className={ui.input} value={f.description} maxLength={500} onChange={(e) => set('description', e.target.value)} placeholder={kind === 'expense' ? 'e.g. Supabase Pro, December' : 'e.g. Sidebar ad, Gita Jayanti week'} />
        </label>
        <label className={ui.field}>
          <span className={ui.label}>Reference (invoice, UTR or bank reference)</span>
          <input className={ui.input} value={f.reference} maxLength={80} onChange={(e) => set('reference', e.target.value)} />
        </label>
        {(campaigns.data ?? []).length > 0 && (
          <label className={ui.field}>
            <span className={ui.label}>Campaign (optional)</span>
            <select className={ui.select} value={f.campaignId ?? ''} onChange={(e) => set('campaignId', e.target.value || null)}>
              <option value="">None</option>
              {(campaigns.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <p className={ui.hint}>
        {kind === 'expense' && f.category === 'founder_compensation'
          ? 'Founder compensation is kept separate from company operating expenses. Record only what was actually paid.'
          : 'Record only money that actually moved. It stays “Not verified” until checked against the statement.'}
      </p>
      {error && (
        <p className={ui.error} role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
