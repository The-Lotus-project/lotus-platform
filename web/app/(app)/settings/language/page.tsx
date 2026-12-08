import type { Metadata } from 'next';
import LanguageView from '@/modules/settings/LanguageView';

export const metadata: Metadata = { title: 'Language – LOTUS' };

export default function LanguagePage() {
  return <LanguageView />;
}
