import type { Metadata } from 'next';
import CommunitiesAdminView from '@/modules/admin/CommunitiesAdminView';

export const metadata: Metadata = { title: 'Community Management' };

export default function AdminCommunitiesPage() {
  return <CommunitiesAdminView />;
}
