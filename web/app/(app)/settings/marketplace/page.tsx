import type { Metadata } from 'next';
import MarketplaceSettingsView from '@/modules/settings/MarketplaceSettingsView';

export const metadata: Metadata = { title: 'Marketplace settings – LOTUS' };

export default function Page() {
  return <MarketplaceSettingsView />;
}
