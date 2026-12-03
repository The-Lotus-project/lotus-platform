'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Post } from '@/lib/lotus';
import { useSession } from '@/components/app/SessionProvider';

/**
 * Paged list of posts (whole feed, or one member's posts) with infinite scroll.
 * Reloads from the start whenever a post is created elsewhere (postsVersion).
 */
export function usePostList(authorId?: string, pageSize = 10) {
  const { api, postsVersion } = useSession();
  const [posts, setPosts] = useState<Post[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const busy = useRef(false);

  const load = useCallback(
    async (from: string | null) => {
      if (busy.current) return;
      busy.current = true;
      setLoading(true);
      setError(null);
      try {
        const page = await api.listFeed({ cursor: from, limit: pageSize, authorId });
        setPosts((cur) => (from ? [...cur, ...page.posts.filter((p) => !cur.some((c) => c.id === p.id))] : page.posts));
        setCursor(page.nextCursor);
        setDone(!page.nextCursor);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not load posts.');
      } finally {
        busy.current = false;
        setLoading(false);
      }
    },
    [api, authorId, pageSize],
  );

  useEffect(() => {
    load(null);
  }, [load, postsVersion]);

  const loadMore = useCallback(() => {
    if (!done && cursor) load(cursor);
  }, [cursor, done, load]);

  const remove = useCallback((id: string) => setPosts((cur) => cur.filter((p) => p.id !== id)), []);
  const prepend = useCallback((p: Post) => setPosts((cur) => [p, ...cur.filter((c) => c.id !== p.id)]), []);

  /** Attach to a sentinel element at the end of the list. */
  const sentinel = useCallback(
    (node: HTMLElement | null) => {
      if (!node) return;
      const io = new IntersectionObserver((entries) => entries[0].isIntersecting && loadMore(), { rootMargin: '600px' });
      io.observe(node);
      return () => io.disconnect();
    },
    [loadMore],
  );

  return { posts, loading, error, done, loadMore, retry: () => load(null), remove, prepend, sentinel };
}
