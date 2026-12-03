import type { Metadata } from 'next';
import LotusAiView from '@/modules/lotus-ai/LotusAiView';

export const metadata: Metadata = { title: 'Lotus AI – LOTUS' };

export default function LotusAiPage() {
  return <LotusAiView />;
}
