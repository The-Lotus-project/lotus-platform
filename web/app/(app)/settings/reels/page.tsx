import type { Metadata } from 'next';
import ReelsSettingsView from '@/modules/settings/ReelsSettingsView';

export const metadata: Metadata = { title: 'Reels settings – LOTUS' };

export default function ReelsSettingsPage() {
  return <ReelsSettingsView />;
}
