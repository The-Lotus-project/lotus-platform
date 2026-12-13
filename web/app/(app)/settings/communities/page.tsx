import type { Metadata } from 'next';
import CommunitySettingsView from '@/modules/settings/CommunitySettingsView';

export const metadata: Metadata = { title: 'Community settings – LOTUS' };

export default function Page() {
  return <CommunitySettingsView />;
}
