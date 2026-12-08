import type { Metadata } from 'next';
import SettingsView from '@/modules/settings/SettingsView';

export const metadata: Metadata = { title: 'General Settings – LOTUS' };

export default function GeneralSettingsPage() {
  return <SettingsView />;
}
