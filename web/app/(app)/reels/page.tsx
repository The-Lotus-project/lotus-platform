import type { Metadata } from 'next';
import { Suspense } from 'react';
import ReelsView from '@/modules/reels/ReelsView';

export const metadata: Metadata = { title: 'Reels – LOTUS' };

export default function ReelsPage() {
  return (
    <Suspense>
      <ReelsView />
    </Suspense>
  );
}
