import type { Metadata } from 'next';
import { Suspense } from 'react';
import ProfileView from '@/modules/profile/ProfileView';

export const metadata: Metadata = { title: 'Profile – LOTUS' };

/** The signed-in member's own profile. */
export default function MyProfilePage() {
  return (
    <Suspense>
      <ProfileView />
    </Suspense>
  );
}
