'use client';

import { ErrorState, Loading } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import { downloadCsv, EXPENSE_CATEGORIES, getRevenueSummary, REVENUE_SOURCES } from '@/lib/lotus/revenueApi';
import panel from '../panel.module.css';
import { usePeriod } from './RevenueView';
import { inr } from './format';
import css from './revenue.module.css';

/** Financial Reports: an income statement of verified records for any period, to download for the accountant. */
export function ReportsTab() {
  const { range, picker } = usePeriod('last_month');
  const s = useLoad(() => getRevenueSummary(range.from, range.to), [range.from, range.to]);
  const d = s.data;

  const lines: [string, number, 'head' | 'minus' | 'total' | 'row'][] = d
    ? [
        ['Revenue', 0, 'head'],
        ...Object.entries(REVENUE_SOURCES).map(([k, l]) => [`  ${l}`, d.revenueBySource[k] ?? 0, 'row'] as [string, number, 'row']),
        ['Gross revenue', d.grossRevenue, 'total'],
        ['Less: refunds', d.refunds, 'minus'],
        ['Less: taxes', d.taxes, 'minus'],
        ['Less: payment gateway fees', d.gatewayFees, 'minus'],
        ['Net revenue', d.netRevenue, 'total'],
        ['Expenses', 0, 'head'],
        ...Object.entries(EXPENSE_CATEGORIES).map(([k, l]) => [`  ${l}`, d.expensesByCategory[k] ?? 0, 'minus'] as [string, number, 'minus']),
        ['Total expenses', d.expenses, 'total'],
        ['Result after expenses', d.resultAfterExpenses, 'total'],
      ]
    : [];

  const csv = () =>
    d &&
    downloadCsv(`lotus-income-statement-${range.from}-to-${range.to}.csv`, [
      ['LOTUS income statement (verified records only)'],
      ['Period', `${range.from} to ${range.to}`],
      [],
      ['Line', 'Amount (INR)'],
      ...lines.map(([l, v, k]) => [l.trim(), k === 'head' ? '' : (k === 'minus' && v ? -v : v).toFixed(2)]),
      [],
      ['Not included (unverified)', ''],
      ['Revenue', d.unverified.revenue.toFixed(2)],
      ['Refunds, taxes, fees', d.unverified.deductions.toFixed(2)],
      ['Expenses', d.unverified.expenses.toFixed(2)],
    ]);

  return (
    <>
      <section className={panel.card}>
        <div className={ui.spread}>
          {picker}
          <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={csv} disabled={!d}>
            Download CSV
          </button>
        </div>
      </section>
      {s.loading && !d && <Loading lines={6} />}
      {s.error && <ErrorState message={s.error} onRetry={s.reload} />}
      {d && (
        <section className={panel.card}>
          <h2 className={panel.cardTitle}>Income statement</h2>
          <p className={ui.muted}>
            Verified records from {range.from} to {range.to}.{' '}
            {d.unverified.entries > 0 ? `${d.unverified.entries} unverified record${d.unverified.entries === 1 ? ' is' : 's are'} left out.` : 'Every record in this period is verified or void.'}
          </p>
          <table className={`${panel.table} ${css.statement}`}>
            <tbody>
              {lines.map(([l, v, k]) => (
                <tr key={l} className={k === 'head' ? css.head : k === 'total' ? css.total : v ? '' : css.zero}>
                  <td>{l.trim()}</td>
                  <td className={panel.num}>{k === 'head' ? '' : `${k === 'minus' && v ? '− ' : ''}${inr(v)}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={ui.hint}>For bookkeeping help only. GST returns, TDS and income tax need a chartered accountant’s review.</p>
        </section>
      )}
    </>
  );
}
