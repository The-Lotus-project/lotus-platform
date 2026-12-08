import type { Metadata } from 'next';
import SettingsView from '@/modules/admin/SettingsView';

export const metadata: Metadata = { title: 'Website Settings' };

export default function AdminSettingsPage() {
  return <SettingsView />;
}
