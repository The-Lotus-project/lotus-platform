import type { Metadata } from 'next';
import ProfileSettingsView from '@/modules/settings/ProfileSettingsView';

export const metadata: Metadata = { title: 'Profile settings – LOTUS' };

export default function Page() {
  return <ProfileSettingsView />;
}
