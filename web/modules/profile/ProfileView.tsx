'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { Profile } from '@/lib/lotus';
import { useSession } from '@/components/app/SessionProvider';
import AboutTab from './tabs/AboutTab';
import ActivityTab from './tabs/ActivityTab';
import BadgesTab from './tabs/BadgesTab';
import CoursesTab from './tabs/CoursesTab';
import DashboardTab from './tabs/DashboardTab';
import FriendsTab from './tabs/FriendsTab';
import ProfileHeader from './ProfileHeader';
import styles from './profile.module.css';

export const PROFILE_TABS = ['About', 'Dashboard', 'Soulmate', 'Courses', 'Badges', 'Activity'] as const;
type Tab = (typeof PROFILE_TABS)[number];

/** Profile module. Shows the signed-in member (`/profile`) or anyone else (`/profile/<username>`). */
export default function ProfileView({ username }: { username?: string }) {
  const { api, me, setMe } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [missing, setMissing] = useState(false);

  const isMe = !username || username.toLowerCase() === me.username.toLowerCase();
  const tabParam = params.get('tab');
  const tab: Tab = PROFILE_TABS.find((t) => t.toLowerCase() === tabParam) ?? 'About';

  useEffect(() => {
    if (isMe) {
      setProfile(me);
      return;
    }
    setProfile(null);
    setMissing(false);
    api
      .getProfileByUsername(username!)
      .then((p) => (p ? setProfile(p) : setMissing(true)))
      .catch(() => setMissing(true));
  }, [api, isMe, me, username]);

  const onUpdated = (p: Profile) => {
    setProfile(p);
    if (isMe) {
      setMe(p);
      // Keep the address in step with a changed username.
      if (username && username !== p.username) router.replace(`/profile/${p.username}`);
    }
  };

  if (missing) {
    return (
      <div className={styles.missing}>
        <h1>Profile not found</h1>
        <p>There is no member called @{username}.</p>
        <Link href="/feed">Back to Feed</Link>
      </div>
    );
  }
  if (!profile) return <div className={styles.loading} aria-busy="true" />;

  return (
    <div className={styles.profile}>
      <div className={styles.headCard}>
        <ProfileHeader profile={profile} isMe={isMe} onUpdated={onUpdated} />
        <nav className={styles.tabs} aria-label="Profile sections">
          {PROFILE_TABS.map((t) => (
            <Link
              key={t}
              href={t === 'About' ? pathname : `${pathname}?tab=${t.toLowerCase()}`}
              scroll={false}
              className={`${styles.tab} ${t === tab ? styles.tabOn : ''}`}
              aria-current={t === tab ? 'page' : undefined}
            >
              {t}
            </Link>
          ))}
        </nav>
      </div>

      {tab === 'About' && <AboutTab profile={profile} isMe={isMe} onUpdated={onUpdated} />}
      {tab === 'Dashboard' && <DashboardTab profile={profile} isMe={isMe} />}
      {/* Soulmate: your spiritual companions (friends and friend requests). */}
      {tab === 'Soulmate' && <FriendsTab profile={profile} isMe={isMe} />}
      {tab === 'Courses' && <CoursesTab profile={profile} isMe={isMe} />}
      {tab === 'Badges' && <BadgesTab profile={profile} isMe={isMe} />}
      {tab === 'Activity' && <ActivityTab profile={profile} isMe={isMe} />}
    </div>
  );
}
