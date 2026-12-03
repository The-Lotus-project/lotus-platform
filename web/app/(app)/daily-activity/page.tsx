import type { Metadata } from 'next';
import DailyActivityView from '@/modules/daily/DailyActivityView';

export const metadata: Metadata = { title: 'Daily Activity – LOTUS' };

export default function DailyActivityPage() {
  return <DailyActivityView />;
}
