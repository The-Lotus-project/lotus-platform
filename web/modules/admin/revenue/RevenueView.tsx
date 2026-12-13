'use client';

import { useEffect, useState } from 'react';
import { ErrorState, Loading, Notice } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import { EXPENSE_CATEGORIES, getFinanceAccess, getRevenueSummary, REVENUE_SOURCES, type FinanceAccess, type RevenueSummary } from '@/lib/lotus/revenueApi';
import { useAdminRole } from '../AdminShell';
import panel from '../panel.module.css';
import { AdvertisersTab } from './AdvertisersTab';
import { AdsTab } from './AdsTab';
import { BookingsTab } from './BookingsTab';
import { AllocationTab } from './AllocationTab';
import { RecordsTab } from './RecordsTab';
import { ReportsTab } from './ReportsTab';
import { SetupTab } from './SetupTab';
import { inr, PERIODS, periodRange, type PeriodId } from './format';
import css from './revenue.module.css';

type Tab = 'dashboard' | 'ads' | 'bookings' | 'advertisers' | 'records' | 'allocation' | 'reports' | 'setup';
const TABS: { id: Tab; label: string; finance: boolean }[] = [
  { id: 'dashboard', label: 'Revenue Dashboard', finance: true },
  { id: 'ads', label: 'Advertisements', finance: false },
  { id: 'bookings', label: 'Shop & Ad requests', finance: false },
  { id: 'advertisers', label: 'Advertisers & Campaigns', finance: true },
  { id: 'records', label: 'Transactions & Expenses', finance: true },
  { id: 'allocation', label: 'Funds & Allocation', finance: true },
  { id: 'reports', label: 'Financial Reports', finance: true },
  { id: 'setup', label: 'Payments & Setup', finance: false },
];

/**
 * Section 15, Revenue & Monetization (master spec Parts 16 and 17).
 * Advertisement-first, balanced, optional Premium later. No live payments:
 * figures come only from records entered and verified by finance administrators.
 */
export default function RevenueView() {
  const role = useAdminRole();
  const access = useLoad(getFinanceAccess, []);
  const [tab, setTab] = useState<Tab>('dashboard');
  const a: FinanceAccess = access.data ?? { ready: false, canView: false, canManage: false };

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('tab') as Tab | null;
    if (t && TABS.some((x) => x.id === t)) setTab(t);
  }, []);
  // Admins without finance access start on the parts they may use.
  useEffect(() => {
    if (access.data && !access.data.canView && TABS.find((x) => x.id === tab)?.finance) setTab('ads');
  }, [access.data, tab]);

  const pick = (t: Tab) => {
    setTab(t);
    window.history.replaceState(null, '', t === 'dashboard' ? '/admin/revenue' : `/admin/revenue?tab=${t}`);
  };

  return (
    <div className={panel.page}>
      <header className={panel.pageHead}>
        <div>
          <h1>Revenue &amp; Monetization</h1>
          <p>Advertisement-first and balanced. No payments are taken on LOTUS yet: every amount here is a record entered by a finance administrator.</p>
        </div>
        <span className={`${panel.pill} ${panel.pillGrey}`} title="No payment provider is connected">
          Live payments: off
        </span>
      </header>

      {access.loading && !access.data && <Loading lines={3} />}
      {access.error && <ErrorState message={access.error} onRetry={access.reload} />}
      {access.data && !a.ready && (
        <Notice>
          Revenue &amp; Monetization starts working once the LOTUS database update for revenue (file 11) is applied. Until then the right sidebar advertisements keep working as before (Advertisement &amp; Promotion).
        </Notice>
      )}
      {access.data && a.ready && !a.canView && (
        <Notice>
          Financial figures are only shown to finance administrators. {role === 'super_admin' ? 'Give access under Payments & Setup.' : 'A Super Admin can give you access.'} You can still manage advertisements.
        </Notice>
      )}

      {access.data && a.ready && (
        <>
          <nav className={`${panel.segs} ${css.tabs}`} aria-label="Revenue sections">
            {TABS.filter((t) => a.canView || !t.finance).map((t) => (
              <button key={t.id} type="button" className={`${ui.tab} ${tab === t.id ? ui.tabOn : ''}`} aria-pressed={tab === t.id} onClick={() => pick(t.id)}>
                {t.label}
              </button>
            ))}
          </nav>
          {tab === 'dashboard' && a.canView && <Dashboard />}
          {tab === 'ads' && <AdsTab canSeeCampaigns={a.canView} />}
          {tab === 'bookings' && <BookingsTab />}
          {tab === 'advertisers' && a.canView && <AdvertisersTab canManage={a.canManage} />}
          {tab === 'records' && a.canView && <RecordsTab canManage={a.canManage} />}
          {tab === 'allocation' && a.canView && <AllocationTab canManage={a.canManage} isSuper={role === 'super_admin'} />}
          {tab === 'reports' && a.canView && <ReportsTab />}
          {tab === 'setup' && <SetupTab isSuper={role === 'super_admin'} canView={a.canView} />}
        </>
      )}
    </div>
  );
}

/** Period picker shared by the dashboard, records and reports. */
export function usePeriod(initial: PeriodId = 'fy') {
  const [id, setId] = useState<PeriodId>(initial);
  const [custom, setCustom] = useState(periodRange('month'));
  const range = id === 'custom' ? custom : periodRange(id);
  const picker = (
    <div className={panel.toolbar}>
      <select className={ui.select} style={{ width: 'auto' }} value={id} onChange={(e) => setId(e.target.value as PeriodId)} aria-label="Period">
        {PERIODS.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </select>
      {id === 'custom' ? (
        <>
          <input className={ui.input} style={{ width: 'auto' }} type="date" value={custom.from} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} aria-label="From" />
          <span className={ui.muted}>to</span>
          <input className={ui.input} style={{ width: 'auto' }} type="date" value={custom.to} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} aria-label="To" />
        </>
      ) : (
        <span className={ui.muted}>
          {range.from} to {range.to}
        </span>
      )}
    </div>
  );
  return { range, picker };
}

function Stat({ label, value, note, tone }: { label: string; value: number; note?: string; tone?: 'minus' | 'result' }) {
  return (
    <div className={panel.stat}>
      <span className={panel.statLabel}>{label}</span>
      <span className={`${panel.statValue} ${css.money} ${tone === 'minus' ? css.minus : ''} ${tone === 'result' && value < 0 ? css.negative : ''}`}>
        {tone === 'minus' && value ? '− ' : ''}
        {inr(value)}
      </span>
      {note && <span className={panel.statNote}>{note}</span>}
    </div>
  );
}

export function BreakdownTable({ title, labels, values, empty }: { title: string; labels: Record<string, string>; values: Record<string, number>; empty: string }) {
  const total = Object.values(values).reduce((a, b) => a + b, 0);
  return (
    <section className={panel.card}>
      <h2 className={panel.cardTitle}>{title}</h2>
      {total === 0 && <p className={ui.muted}>{empty}</p>}
      <div className={panel.tableWrap}>
        <table className={panel.table}>
          <tbody>
            {Object.entries(labels).map(([k, label]) => {
              const v = values[k] ?? 0;
              return (
                <tr key={k} className={v ? '' : css.zero}>
                  <td>{label}</td>
                  <td className={panel.num}>{inr(v)}</td>
                  <td className={css.share}>
                    {total > 0 && (
                      <div className={panel.meter} aria-hidden>
                        <i style={{ width: `${Math.round((v / total) * 100)}%` }} />
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Dashboard() {
  const { range, picker } = usePeriod('fy');
  const s = useLoad(() => getRevenueSummary(range.from, range.to), [range.from, range.to]);
  const d: RevenueSummary | null = s.data;
  return (
    <>
      <section className={panel.card}>{picker}</section>
      {s.loading && !d && <Loading lines={4} />}
      {s.error && <ErrorState message={s.error} onRetry={s.reload} />}
      {d && (
        <>
          {d.unverified.entries > 0 && (
            <Notice>
              {d.unverified.entries} record{d.unverified.entries === 1 ? ' is' : 's are'} not verified yet ({inr(d.unverified.revenue)} revenue, {inr(d.unverified.deductions)} deductions,{' '}
              {inr(d.unverified.expenses)} expenses). Unverified amounts are left out of every figure below until a finance manager checks them against the bank or provider statement.
            </Notice>
          )}
          <section className={panel.stats} aria-label="Verified figures">
            <Stat label="Gross revenue" value={d.grossRevenue} note="Verified income, before anything is taken off" />
            <Stat label="Refunds" value={d.refunds} tone="minus" />
            <Stat label="Taxes" value={d.taxes} tone="minus" note="e.g. GST collected and payable" />
            <Stat label="Payment gateway fees" value={d.gatewayFees} tone="minus" />
            <Stat label="Net revenue" value={d.netRevenue} note="Gross minus refunds, taxes and fees" />
            <Stat label="Expenses" value={d.expenses} tone="minus" note="Operations, infrastructure, development, marketing, founder compensation, reserve" />
            <Stat label="Result after expenses" value={d.resultAfterExpenses} tone="result" note="Not the same as profit for tax purposes; ask your CA" />
          </section>
          <div className={panel.grid2}>
            <BreakdownTable title="Revenue by source" labels={REVENUE_SOURCES} values={d.revenueBySource} empty="No verified revenue in this period." />
            <BreakdownTable title="Expenses by category" labels={EXPENSE_CATEGORIES} values={d.expensesByCategory} empty="No verified expenses in this period." />
          </div>
          {d.monthly.length > 0 && (
            <section className={panel.card}>
              <h2 className={panel.cardTitle}>Month by month (verified)</h2>
              <div className={panel.tableWrap}>
                <table className={panel.table}>
                  <thead>
                    <tr>
                      <th>Month</th>
                      <th className={panel.num}>Revenue</th>
                      <th className={panel.num}>Refunds, taxes, fees</th>
                      <th className={panel.num}>Expenses</th>
                      <th className={panel.num}>Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.monthly.map((m) => (
                      <tr key={m.month}>
                        <td>{new Date(`${m.month}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</td>
                        <td className={panel.num}>{inr(m.revenue)}</td>
                        <td className={panel.num}>{inr(m.deductions)}</td>
                        <td className={panel.num}>{inr(m.expenses)}</td>
                        <td className={panel.num}>{inr(m.revenue - m.deductions - m.expenses)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          <section className={panel.card}>
            <h2 className={panel.cardTitle}>Allocation of net revenue (indicative)</h2>
            {d.allocation ? (
              <>
                <p className={ui.muted}>
                  By the approved rule from {d.allocation.effectiveFrom}, applied to {inr(d.allocation.basis)} verified net revenue. This is a plan for the money, not a payment: founder compensation is
                  only paid when recorded as an expense.
                </p>
                <div className={panel.stats} style={{ marginTop: '1.2rem' }}>
                  {(
                    [
                      ['Company operations', d.allocation.operations],
                      ['Infrastructure', d.allocation.infrastructure],
                      ['Development fund', d.allocation.development],
                      ['Marketing', d.allocation.marketing],
                      ['Founder compensation', d.allocation.founder],
                      ['Reserve fund', d.allocation.reserve],
                    ] as [string, number][]
                  ).map(([l, v]) => (
                    <Stat key={l} label={l} value={v} />
                  ))}
                </div>
              </>
            ) : (
              <p className={ui.muted}>No allocation rule is approved yet. A finance manager proposes one under Funds &amp; Allocation and a Super Admin approves it.</p>
            )}
          </section>
        </>
      )}
    </>
  );
}
