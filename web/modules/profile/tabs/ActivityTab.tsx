'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { timeAgo, type ActivityItem, type Profile } from '@/lib/lotus';
import { useSession } from '@/components/app/SessionProvider';
import styles from '../profile.module.css';

const ICON: Record<ActivityItem['kind'], string> = { post: '📝', comment: '💬', reaction: '🙏', friend: '🤝', community: '🪷' };

/** Activity tab: the member's recent posts, comments, reactions and more. */
export default function ActivityTab({ profile }: { profile: Profile; isMe: boolean }) {
  const { api, postsVersion } = useSession();
  const [items, setItems] = useState<ActivityItem[] | null>(null);

  useEffect(() => {
    api.listActivity(profile.id).then(setItems).catch(() => setItems([]));
  }, [api, profile.id, postsVersion]);

  return (
    <section className={styles.panel} aria-label="Activity">
      <h2 className={styles.panelTitle}>Recent activity</h2>
      {!items && <p className={styles.emptySmall}>Loading…</p>}
      {items?.length === 0 && <p className={styles.emptySmall}>No activity yet.</p>}
      <ol className={styles.timeline}>
        {items?.map((a) => (
          <li key={a.id}>
            <span aria-hidden>{ICON[a.kind]}</span>
            <div>
              {a.postId ? <Link href={`/feed?post=${a.postId}`}>{a.text}</Link> : <b>{a.text}</b>}
              <small>{timeAgo(a.createdAt)}</small>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
