import type { Metadata } from 'next';
import DatabaseView from '@/modules/admin/DatabaseView';

export const metadata: Metadata = { title: 'Database & Backup' };

export default function AdminDatabasePage() {
  return <DatabaseView />;
}
