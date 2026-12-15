'use client';

import { useSearchParams } from 'next/navigation';
import { Fragment, useEffect, useState } from 'react';
import type { Post } from '@/lib/lotus';
import { getFeedAds, type FeedAd } from '@/lib/lotus/revenueApi';
import SponsoredCard from '@/components/ads/SponsoredCard';
import { useSession } from '@/components/app/SessionProvider';
import CreateGate, { type CreateChoice } from '@/components/creator/CreateGate';
import CreateMenu from '@/components/creator/CreateMenu';
import PostCard from '@/components/posts/PostCard';
import { usePostList } from '@/components/posts/usePostList';
import styles from './feed.module.css';
import Stories from './Stories';

/** Newsfeed: Stories, then the endless list of posts from the community. (Section tabs live in the header.) */
export default function FeedView() {
  const { api, bumpPosts } = useSession();
  const params = useSearchParams();
  const focusId = params.get('post');
  const { posts, loading, error, done, retry, remove, prepend, sentinel } = usePostList();
  const [focused, setFocused] = useState<Post | null>(null);
  const [creating, setCreating] = useState<CreateChoice | null>(null);
  // Balanced advertising: at most one sponsored card every N posts (admin setting, never before post N).
  const [feedAds, setFeedAds] = useState<{ every: number; ads: FeedAd[] }>({ every: 0, ads: [] });

  useEffect(() => {
    getFeedAds().then(setFeedAds, () => undefined);
  }, []);

  // A shared link (/feed?post=…) shows that post first, even if it is older than the first page.
  useEffect(() => {
    if (!focusId) return setFocused(null);
    api.getPost(focusId).then(setFocused).catch(() => setFocused(null));
  }, [api, focusId]);

  const list = focused ? [focused, ...posts.filter((p) => p.id !== focused.id)] : posts;

  return (
    <div className={styles.feed}>
      <Stories />

      {list.map((p, i) => {
        const slot =
          feedAds.every > 0 && feedAds.ads.length > 0 && (i + 1) % feedAds.every === 0 ? feedAds.ads[((i + 1) / feedAds.every - 1) % feedAds.ads.length] : null;
        return (
          <Fragment key={p.id}>
            <PostCard post={p} variant="compact" boxed highlight={p.id === focusId} onDeleted={remove} />
            {slot && <SponsoredCard ad={slot} />}
          </Fragment>
        );
      })}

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
          <CreateMenu id="lotus-feed-create-menu" align="center" onPick={setCreating}>
            {(trigger) => (
              <button type="button" {...trigger}>
                Create a post
              </button>
            )}
          </CreateMenu>
        </div>
      )}

      {!done && <div ref={sentinel} className={styles.sentinel} />}
      {done && list.length > 0 && <p className={styles.end}>You&apos;re all caught up 🙏</p>}

      {creating && (
        <CreateGate
          initial={creating}
          onClose={() => setCreating(null)}
          onCreated={(p) => {
            prepend(p);
            setCreating(null);
          }}
          onDone={() => {
            setCreating(null);
            bumpPosts();
          }}
        />
      )}
    </div>
  );
}
