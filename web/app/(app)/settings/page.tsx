import type { Metadata } from 'next';
import SettingsView from '@/modules/settings/SettingsView';

export const metadata: Metadata = { title: 'Settings – LOTUS' };

export default function SettingsPage() {
  return <SettingsView />;
}
