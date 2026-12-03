import { redirect } from 'next/navigation';

/** The Privacy Policy is part of the combined "Terms of Service & Privacy Policy" page. */
export default function PrivacyPage() {
  redirect('/terms');
}
