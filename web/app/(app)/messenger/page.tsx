import type { Metadata } from 'next';
import { Suspense } from 'react';
import MessengerView from '@/modules/messenger/MessengerView';

export const metadata: Metadata = { title: 'Messenger – LOTUS' };

export default function MessengerPage() {
  return (
    <Suspense>
      <MessengerView />
    </Suspense>
  );
}
