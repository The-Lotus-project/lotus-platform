import type { Metadata } from 'next';
import CommunitiesView from '@/modules/communities/CommunitiesView';

export const metadata: Metadata = { title: 'Communities – LOTUS' };

export default function CommunitiesPage() {
  return <CommunitiesView />;
}
