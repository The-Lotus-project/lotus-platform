import type { Metadata } from 'next';
import SupportView from '@/modules/admin/SupportView';

export const metadata: Metadata = { title: 'Support & Communication' };

export default function AdminSupportPage() {
  return <SupportView />;
}
