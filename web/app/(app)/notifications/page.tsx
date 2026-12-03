import type { Metadata } from 'next';
import NotificationsView from '@/modules/notifications/NotificationsView';

export const metadata: Metadata = { title: 'Notifications – LOTUS' };

export default function NotificationsPage() {
  return <NotificationsView />;
}
