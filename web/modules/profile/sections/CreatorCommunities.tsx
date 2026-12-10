'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { compactNumber, timeAgo } from '@/lib/lotus';
import { getCreatorActivity, type CommunityCard, type FeedPost } from '@/lib/lotus/communityApi';
import { UsersIcon } from '@/components/app/AppIcons';
import styles from '../profile.module.css';

/**
 * Community Creator profile section: shown on a member's profile when they created or
 * moderate communities. Their picture, cover, name, bio and role come from the same
 * editable member profile (one profile per person, no duplicate).
 */
export default function CreatorCommunities({ profileId, isMe }: { profileId: string; isMe: boolean }) {
  const [data, setData] = useState<{ created: CommunityCard[]; moderates: CommunityCard[]; recent: FeedPost[] } | null>(null);
  useEffect(() => {
    let live = true;
    getCreatorActivity(profileId)
      .then((d) => live && setData(d))
      .catch(() => live && setData(null));
    return () => {
      live = false;
    };
  }, [profileId]);

  if (!data || (data.created.length === 0 && data.moderates.length === 0)) return null;

  const row = (c: CommunityCard, note: string) => (
    <Link key={c.id} href={`/groups/${c.id}`} className={styles.commRow}>
      {c.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={c.imageUrl} alt="" />
      ) : (
        <span className={styles.commNoImg} aria-hidden>
          <UsersIcon />
        </span>
      )}
      <span className={styles.commText}>
        <b>{c.name}</b>
        <small>
          {note} · {compactNumber(c.memberCount)} Members{c.isSuper ? ' · Super Community' : ''}
        </small>
      </span>
    </Link>
  );

  return (
    <section className={styles.panel} aria-labelledby="creator-comms">
      <div className={styles.cardHead}>
        <h2 id="creator-comms">{data.created.length > 0 ? 'Community Creator' : 'Community Moderator'}</h2>
        {isMe && (
          <Link href="/groups" className={styles.creatorLink}>
            Manage
          </Link>
        )}
      </div>
      <div className={styles.aboutComms}>
        {data.created.map((c) => row(c, c.isSuper ? 'Created (Super Community)' : 'Created'))}
        {data.moderates.map((c) => row(c, 'Moderator'))}
      </div>
      {data.recent.length > 0 && (
        <>
          <h3 className={styles.creatorSub}>Community activity</h3>
          <ul className={styles.creatorActivity}>
            {data.recent.map((p) => (
              <li key={p.id}>
                <Link href={`/groups/${p.communityId}?post=${p.id}`}>
                  <b>{p.communityName}</b> · {p.content ? p.content.slice(0, 90) : p.videoUrl ? 'Shared a video' : 'Shared photos'}
                </Link>
                <small>{timeAgo(p.createdAt)}</small>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
