import type { Metadata } from 'next';
import RevenueView from '@/modules/admin/revenue/RevenueView';

export const metadata: Metadata = { title: 'Revenue & Monetization' };

export default function AdminRevenuePage() {
  return <RevenueView />;
}
