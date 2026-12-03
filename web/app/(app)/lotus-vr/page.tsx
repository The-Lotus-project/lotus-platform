import type { Metadata } from 'next';
import LotusVrView from '@/modules/info/LotusVrView';

export const metadata: Metadata = { title: 'Lotus VR – LOTUS' };

export default function LotusVrPage() {
  return <LotusVrView />;
}
