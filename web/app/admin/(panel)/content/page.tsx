import type { Metadata } from 'next';
import ContentView from '@/modules/admin/ContentView';

export const metadata: Metadata = { title: 'Content' };

export default function AdminContentPage() {
  return <ContentView />;
}
