import type { Metadata } from 'next';
import ReportsView from '@/modules/admin/ReportsView';

export const metadata: Metadata = { title: 'Reports & Analytics' };

export default function AdminReportsPage() {
  return <ReportsView />;
}
