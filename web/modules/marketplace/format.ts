import type { ListingCurrency } from '@/lib/lotus';

export const price = (amount: number, currency: ListingCurrency) =>
  new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-GB', { style: 'currency', currency, maximumFractionDigits: amount % 1 ? 2 : 0 }).format(amount);
