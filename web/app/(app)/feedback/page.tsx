import type { Metadata } from 'next';
import FeedbackView from '@/modules/feedback/FeedbackView';

export const metadata: Metadata = { title: 'Feedback – LOTUS' };

export default function FeedbackPage() {
  return <FeedbackView />;
}
