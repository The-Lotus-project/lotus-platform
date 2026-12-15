import type { Metadata } from 'next';
import RightSidebarView from '@/modules/admin/RightSidebarView';

export const metadata: Metadata = { title: 'Advertisement & Promotion' };

export default function AdminRightSidebarPage() {
  return <RightSidebarView />;
}
