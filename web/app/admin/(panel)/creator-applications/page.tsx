import type { Metadata } from 'next';
import CreatorApplications from '@/modules/admin/CreatorApplications';

export const metadata: Metadata = { title: 'Creator Applications' };

export default function AdminCreatorApplicationsPage() {
  return <CreatorApplications />;
}
