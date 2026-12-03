import type { Metadata } from 'next';
import { Suspense } from 'react';
import FeedView from '@/modules/feed/FeedView';

export const metadata: Metadata = { title: 'Feed – LOTUS' };

export default function FeedPage() {
  return (
    <Suspense>
      <FeedView />
    </Suspense>
  );
}
