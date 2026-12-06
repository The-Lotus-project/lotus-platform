import type { Metadata } from 'next';
import SettingsMenu from '@/modules/settings/SettingsMenu';

export const metadata: Metadata = { title: 'Settings – LOTUS' };

export default function SettingsPage() {
  return <SettingsMenu />;
}
