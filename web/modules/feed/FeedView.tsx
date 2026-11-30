'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { Post } from '@/lib/lotus';
import { HomeIcon, ReelsIcon, StoreIcon, UsersIcon } from '@/components/app/AppIcons';
import { useSession } from '@/components/app/SessionProvider';
import CreatePostModal from '@/components/posts/CreatePostModal';
import PostCard from '@/components/posts/PostCard';
import { usePostList } from '@/components/posts/usePostList';
import styles from './feed.module.css';

const TABS = [
  { label: 'Feeds', href: '/feed', Icon: HomeIcon },
  { label: 'Group', href: '/groups', Icon: UsersIcon },
  { label: 'Reels', href: '/reels', Icon: ReelsIcon },
  { label: 'Marketplace', href: '/marketplace', Icon: StoreIcon },
];

/** Feed module: tabs and the endless list of posts from the community. */
export default function FeedView() {
  const { api } = useSession();
  const params = useSearchParams();
  const focusId = params.get('post');
  const { posts, loading, error, done, retry, remove, prepend, sentinel } = usePostList();
  const [focused, setFocused] = useState<Post | null>(null);
  const [creating, setCreating] = useState(false);

  // A shared link (/feed?post=…) shows that post first, even if it is older than the first page.
  useEffect(() => {
    if (!focusId) return setFocused(null);
    api.getPost(focusId).then(setFocused).catch(() => setFocused(null));
  }, [api, focusId]);

  const list = focused ? [focused, ...posts.filter((p) => p.id !== focused.id)] : posts;

  return (
    <div className={styles.feed}>
      <nav className={styles.tabs} aria-label="Sections">
        {TABS.map(({ label, href, Icon }) => (
          <Link key={href} href={href} className={`${styles.tab} ${href === '/feed' ? styles.tabOn : ''}`} aria-current={href === '/feed' ? 'page' : undefined}>
            <Icon /> {label}
          </Link>
        ))}
      </nav>

      {list.map((p) => (
        <PostCard key={p.id} post={p} highlight={p.id === focusId} onDeleted={remove} />
      ))}

      {loading && (
        <div className={styles.skeleton} aria-busy="true" aria-label="Loading posts">
          <span />
          <span />
          <span />
        </div>
      )}

      {error && (
        <div className={styles.state}>
          <p>{error}</p>
          <button type="button" onClick={retry}>
            Try again
          </button>
        </div>
      )}

      {!loading && !error && list.length === 0 && (
        <div className={styles.state}>
          <p>No posts yet. Be the first to share something with the community.</p>
          <button type="button" onClick={() => setCreating(true)}>
            Create a post
          </button>
        </div>
      )}

      {!done && (
<div ref={sentinel} className={styles.sentinel} />
      )}
      {done && list.length > 0 && <p className={styles.end}>You&apos;re all caught up 🙏</p>}

      {creating && (
        <CreatePostModal
          onClose={() => setCreating(false)}
          onCreated={(p) => {
            prepend(p);
            setCreating(false);
          }}
        />
      )}
    </div>
  );
}
