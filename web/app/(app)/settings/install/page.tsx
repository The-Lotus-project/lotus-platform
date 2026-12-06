import type { Metadata } from 'next';
import InstallView from '@/modules/settings/InstallView';

export const metadata: Metadata = { title: 'Install LOTUS' };

export default function InstallPage() {
  return <InstallView />;
}
