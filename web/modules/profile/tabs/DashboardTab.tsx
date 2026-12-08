'use client';

import { useEffect, useState } from 'react';
import { compactNumber, DAILY_GOALS, type Profile, type ProfileStats } from '@/lib/lotus';
import { useSession } from '@/components/app/SessionProvider';
import styles from '../profile.module.css';

/** Dashboard tab: activity numbers for the member. */
export default function DashboardTab({ profile, isMe }: { profile: Profile; isMe: boolean }) {
  const { api, postsVersion } = useSession();
  const [stats, setStats] = useState<ProfileStats | null>(null);

  useEffect(() => {
    api.getProfileStats(profile.id).then(setStats).catch(() => setStats(null));
  }, [api, profile.id, postsVersion]);

  if (!stats) return <section className={styles.panel}>Loading…</section>;

  const tiles = [
    { label: 'Posts', value: compactNumber(stats.posts) },
    { label: 'Reactions received', value: compactNumber(stats.reactionsReceived) },
    { label: 'Comments written', value: compactNumber(stats.comments) },
    { label: 'Soulmates', value: compactNumber(stats.friends) },
    ...(isMe
      ? [
          { label: 'Rounds chanted today', value: `${stats.chantRoundsToday}/${DAILY_GOALS.chantRounds}` },
          { label: 'Chanting streak', value: `${stats.chantStreakDays} day${stats.chantStreakDays === 1 ? '' : 's'}` },
        ]
      : []),
  ];

  return (
    <section className={styles.panel} aria-label="Dashboard">
      <h2 className={styles.panelTitle}>Dashboard</h2>
      <div className={styles.tiles}>
        {tiles.map((t) => (
          <div key={t.label} className={styles.tile}>
            <b>{t.value}</b>
            <small>{t.label}</small>
          </div>
        ))}
      </div>
      {isMe && <p className={styles.hint}>Tip: tap the rings under Daily Activity in the menu to log your rounds, reading and seva.</p>}
    </section>
  );
}
