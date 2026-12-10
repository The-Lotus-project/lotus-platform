/** Rupees with Indian digit grouping, e.g. ₹1,25,000.00 */
const INR = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const inr = (n: number) => INR.format(n || 0);

const pad = (n: number) => String(n).padStart(2, '0');
export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => isoDate(new Date());

export type PeriodId = 'month' | 'last_month' | 'quarter' | 'fy' | 'last_fy' | 'custom';
export const PERIODS: { id: PeriodId; label: string }[] = [
  { id: 'month', label: 'This month' },
  { id: 'last_month', label: 'Last month' },
  { id: 'quarter', label: 'Last 3 months' },
  { id: 'fy', label: 'This financial year' },
  { id: 'last_fy', label: 'Last financial year' },
  { id: 'custom', label: 'Custom dates' },
];

/** Indian financial year: 1 April to 31 March. */
export function periodRange(id: PeriodId, now = new Date()): { from: string; to: string } {
  const y = now.getFullYear();
  const m = now.getMonth();
  const fyStart = m >= 3 ? y : y - 1;
  switch (id) {
    case 'last_month':
      return { from: isoDate(new Date(y, m - 1, 1)), to: isoDate(new Date(y, m, 0)) };
    case 'quarter':
      return { from: isoDate(new Date(y, m - 2, 1)), to: isoDate(now) };
    case 'fy':
      return { from: `${fyStart}-04-01`, to: isoDate(now) };
    case 'last_fy':
      return { from: `${fyStart - 1}-04-01`, to: `${fyStart}-03-31` };
    default:
      return { from: isoDate(new Date(y, m, 1)), to: isoDate(now) };
  }
}

export const fmtDate = (d: string | null) => (d ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
export const errText = (e: unknown) => (e instanceof Error ? e.message : 'That did not work.');
