import type { Metadata } from 'next';
import DonateView from '@/modules/info/DonateView';

export const metadata: Metadata = { title: 'Donate for LOTUS' };

export default function DonatePage() {
  return <DonateView />;
}
