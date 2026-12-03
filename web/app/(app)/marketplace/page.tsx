import type { Metadata } from 'next';
import { Suspense } from 'react';
import MarketplaceView from '@/modules/marketplace/MarketplaceView';

export const metadata: Metadata = { title: 'Marketplace – LOTUS' };

export default function MarketplacePage() {
  return (
    <Suspense>
      <MarketplaceView />
    </Suspense>
  );
}
