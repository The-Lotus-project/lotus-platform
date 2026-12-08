'use client';

import type { Profile } from '@/lib/lotus';
import PostCard from '@/components/posts/PostCard';
import { usePostList } from '@/components/posts/usePostList';
import { useSession } from '@/components/app/SessionProvider';
import styles from '../profile.module.css';

/** "Posts" card under Basic Info: the member's own posts, newest first, with infinite scroll. */
export default function ProfilePosts({ profile }: { profile: Profile }) {
  const { me } = useSession();
  const { posts, loading, error, done, retry, remove, sentinel } = usePostList(profile.id, 5);

  return (
    <section className={styles.posts} aria-labelledby="posts-title">
      <h2 id="posts-title" className={styles.postsTitle}>
        Posts
      </h2>
      {posts.map((p) => (
        <PostCard key={p.id} post={p} variant="compact" onDeleted={remove} />
      ))}
      {loading && <p className={styles.emptySmall}>Loading posts…</p>}
      {error && (
        <p className={styles.emptySmall}>
          {error}{' '}
          <button type="button" className={styles.inlineLink} onClick={retry}>
            Try again
          </button>
        </p>
      )}
      {!loading && !error && posts.length === 0 && (
        <p className={styles.emptySmall}>{profile.id === me.id ? 'You have not posted yet. Use the + button at the top to share your first post.' : 'No posts yet.'}</p>
      )}
      {!done && <div ref={sentinel} style={{ height: 1 }} />}
    </section>
  );
}
