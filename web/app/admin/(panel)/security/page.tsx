import type { Metadata } from 'next';
import SecurityView from '@/modules/admin/SecurityView';

export const metadata: Metadata = { title: 'Security & Access Control' };

export default function AdminSecurityPage() {
  return <SecurityView />;
}
