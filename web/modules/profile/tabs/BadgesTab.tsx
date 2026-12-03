'use client';

import { useEffect, useState } from 'react';
import type { Badge, Profile } from '@/lib/lotus';
import { useSession } from '@/components/app/SessionProvider';
import styles from '../profile.module.css';

/** Badges tab: badges the member has earned. */
export default function BadgesTab({ profile, isMe }: { profile: Profile; isMe: boolean }) {
  const { api } = useSession();
  const [badges, setBadges] = useState<Badge[] | null>(null);

  useEffect(() => {
    api.listBadges(profile.id).then(setBadges).catch(() => setBadges([]));
  }, [api, profile.id]);

  return (
    <section className={styles.panel} aria-label="Badges">
      <h2 className={styles.panelTitle}>Badges</h2>
      {!badges && <p className={styles.emptySmall}>Loading…</p>}
      {badges?.length === 0 && <p className={styles.emptySmall}>{isMe ? 'Keep up your sadhana to earn your first badge.' : 'No badges yet.'}</p>}
      <div className={styles.badges}>
        {badges?.map((b) => (
          <div key={b.id} className={styles.badge}>
            <span aria-hidden>{b.icon}</span>
            <b>{b.name}</b>
            <small>{b.description}</small>
            <em>{new Date(b.earnedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</em>
          </div>
        ))}
      </div>
    </section>
  );
}
