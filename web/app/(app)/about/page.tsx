import type { Metadata } from 'next';
import AboutView from '@/modules/settings/AboutView';

export const metadata: Metadata = { title: 'About LOTUS' };

export default function AboutPage() {
  return <AboutView />;
}
