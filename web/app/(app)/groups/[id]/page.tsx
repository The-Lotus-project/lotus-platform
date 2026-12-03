import type { Metadata } from 'next';
import CommunityDetailView from '@/modules/communities/CommunityDetailView';

export const metadata: Metadata = { title: 'Community – LOTUS' };

export default async function CommunityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CommunityDetailView id={decodeURIComponent(id)} />;
}
