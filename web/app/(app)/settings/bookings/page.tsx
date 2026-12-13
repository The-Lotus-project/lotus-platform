import type { Metadata } from 'next';
import BookingView from '@/modules/settings/BookingView';

export const metadata: Metadata = { title: 'Marketplace & Ad booking – LOTUS' };

export default function Page() {
  return <BookingView />;
}
