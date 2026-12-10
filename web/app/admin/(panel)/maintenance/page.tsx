import type { Metadata } from 'next';
import MaintenanceView from '@/modules/admin/MaintenanceView';

export const metadata: Metadata = { title: 'Main Switch & Maintenance' };

export default function AdminMaintenancePage() {
  return <MaintenanceView />;
}
