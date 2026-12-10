import type { Metadata } from 'next';
import AdminProfileView from '@/modules/admin/AdminProfileView';

export const metadata: Metadata = { title: 'My Admin Profile' };

export default function AdminProfilePage() {
  return <AdminProfileView />;
}
