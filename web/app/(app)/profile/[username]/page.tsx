import type { Metadata } from 'next';
import { Suspense } from 'react';
import ProfileView from '@/modules/profile/ProfileView';

type Props = { params: Promise<{ username: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username } = await params;
  return { title: `@${decodeURIComponent(username)} – LOTUS` };
}

/** Any member's profile, by username. */
export default async function MemberProfilePage({ params }: Props) {
  const { username } = await params;
  return (
    <Suspense>
      <ProfileView username={decodeURIComponent(username)} />
    </Suspense>
  );
}
