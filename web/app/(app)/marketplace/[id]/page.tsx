import type { Metadata } from 'next';
import ListingDetailView from '@/modules/marketplace/ListingDetailView';

export const metadata: Metadata = { title: 'Listing – LOTUS Marketplace' };

export default async function ListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ListingDetailView id={decodeURIComponent(id)} />;
}
