import type { Metadata } from 'next';
import SecurityPrivacyView from '@/modules/settings/SecurityPrivacyView';

export const metadata: Metadata = { title: 'Security & Privacy – LOTUS' };

export default function SecurityPrivacyPage() {
  return <SecurityPrivacyView />;
}
