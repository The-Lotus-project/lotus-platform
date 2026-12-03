import type { Metadata } from 'next';
import AdminDashboard from '@/modules/admin/AdminDashboard';

export const metadata: Metadata = { title: 'Admin Dashboard – LOTUS' };

export default function AdminPage() {
  return <AdminDashboard />;
}
