import type { Metadata } from 'next';
import AppearanceView from '@/modules/admin/AppearanceView';

export const metadata: Metadata = { title: 'Website & Appearance' };

export default function AdminAppearancePage() {
  return <AppearanceView />;
}
