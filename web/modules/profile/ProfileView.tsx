'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { Profile } from '@/lib/lotus';
import { LockIcon } from '@/components/app/AppIcons';
import { useSession } from '@/components/app/SessionProvider';
import AboutTab from './tabs/AboutTab';
import ActivityTab from './tabs/ActivityTab';
import BadgesTab from './tabs/BadgesTab';
import CoursesTab from './tabs/CoursesTab';
import DashboardTab from './tabs/DashboardTab';
import FriendsTab from './tabs/FriendsTab';
import ProfileHeader from './ProfileHeader';
import ProfilePosts from './sections/ProfilePosts';
import styles from './profile.module.css';

export const PROFILE_TABS = ['About', 'Dashboard', 'Soulmate', 'Courses', 'Badges', 'Activity'] as const;
type Tab = (typeof PROFILE_TABS)[number];
/** Dashboard, Courses, Badges and Activity are private: other members only get About and Soulmate. */
const PUBLIC_TABS: readonly Tab[] = ['About', 'Soulmate'];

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
  const tabs = isMe ? PROFILE_TABS : PUBLIC_TABS;
  const tab: Tab = tabs.find((t) => t.toLowerCase() === tabParam) ?? 'About';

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
          {tabs.map((t) => (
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

      {tab === 'About' &&
        (isMe || profile.access?.about !== false ? (
          <AboutTab profile={profile} isMe={isMe} onUpdated={onUpdated} />
        ) : (
          <>
            <Hidden name={profile.fullName} what="About" />
            <ProfilePosts profile={profile} />
          </>
        ))}
      {/* Soulmate: your spiritual companions (friends and friend requests). */}
      {tab === 'Soulmate' &&
        (isMe || profile.access?.soulmates !== false ? <FriendsTab profile={profile} isMe={isMe} /> : <Hidden name={profile.fullName} what="Soulmates" />)}
      {isMe && tab === 'Dashboard' && <DashboardTab profile={profile} isMe />}
      {isMe && tab === 'Courses' && <CoursesTab profile={profile} isMe />}
      {isMe && tab === 'Badges' && <BadgesTab profile={profile} isMe />}
      {isMe && tab === 'Activity' && <ActivityTab profile={profile} isMe />}
    </div>
  );
}

/** Shown when the owner keeps a section to themselves (Settings > Profile settings). */
function Hidden({ name, what }: { name: string; what: string }) {
  return (
    <section className={styles.panel} aria-label={what}>
      <div className={styles.privateNote}>
        <LockIcon aria-hidden />
        <p>
          <b>{name.split(' ')[0]} keeps their {what} private.</b>
          <small>Only people they choose can see it.</small>
        </p>
      </div>
    </section>
  );
}
