import { describe, expect, it } from 'vitest';
import { categoryLabel, toCsv } from '@/lib/lotus/revenueApi';
import { inr, periodRange } from '@/modules/admin/revenue/format';

describe('revenue helpers', () => {
  it('CSV cells are quoted and spreadsheet formulas made literal', () => {
    expect(toCsv([['a', 'b,c', 'say "hi"'], [1, null, '=HYPERLINK("x")']])).toBe('a,"b,c","say ""hi"""\r\n1,,"\'=HYPERLINK(""x"")"');
    // Negative numbers stay numbers.
    expect(toCsv([[-5]])).toBe('-5');
  });

  it('Indian financial year runs 1 April to 31 March', () => {
    expect(periodRange('fy', new Date(2026, 11, 10))).toEqual({ from: '2026-04-01', to: '2026-12-10' });
    expect(periodRange('fy', new Date(2027, 1, 3))).toEqual({ from: '2026-04-01', to: '2027-02-03' });
    expect(periodRange('last_fy', new Date(2026, 11, 10))).toEqual({ from: '2025-04-01', to: '2026-03-31' });
    expect(periodRange('last_month', new Date(2026, 0, 15))).toEqual({ from: '2025-12-01', to: '2025-12-31' });
  });

  it('formats rupees the Indian way and names categories', () => {
    expect(inr(125000)).toBe('₹1,25,000.00');
    expect(categoryLabel('expense', 'founder_compensation')).toBe('Founder compensation');
    expect(categoryLabel('tax', 'GST')).toBe('GST');
  });
});
