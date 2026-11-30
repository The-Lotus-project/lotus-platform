'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { timeAgo, type NotificationItem, type SearchResults } from '@/lib/lotus';
import { BellIcon, ChatIcon, MenuIcon, PlusIcon, SearchIcon } from './AppIcons';
import Avatar from './Avatar';
import CreatePostModal from '@/components/posts/CreatePostModal';
import { useSession } from './SessionProvider';
import styles from './shell.module.css';

type Panel = 'search' | 'notifications' | 'messages' | null;

/** "LOTUS" wordmark with the + / search / notifications / messenger buttons. */
export default function TopBar({ onMenu }: { onMenu: () => void }) {
  const { api, bumpPosts } = useSession();
  const router = useRouter();
  const [panel, setPanel] = useState<Panel>(null);
  const [creating, setCreating] = useState(false);
  const [counts, setCounts] = useState({ notifications: 0, messages: 0 });
  const [notes, setNotes] = useState<NotificationItem[]>([]);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResults | null>(null);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.getUnreadCounts().then(setCounts).catch(() => undefined);
  }, [api]);

  // Close panels on outside click.
  useEffect(() => {
    if (!panel) return;
    const onDown = (e: MouseEvent) => !wrap.current?.contains(e.target as Node) && setPanel(null);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setPanel(null);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [panel]);

  // Debounced search.
  useEffect(() => {
    if (panel !== 'search') return;
    const t = setTimeout(() => {
      if (!query.trim()) return setResults(null);
      api.search(query).then(setResults).catch(() => setResults({ people: [], posts: [] }));
    }, 250);
    return () => clearTimeout(t);
  }, [api, query, panel]);

  const toggle = async (p: Panel) => {
    setPanel((cur) => (cur === p ? null : p));
    if (p === 'notifications' && panel !== 'notifications') {
      setNotes(await api.listNotifications());
      if (counts.notifications) {
        await api.markNotificationsRead();
        setCounts((c) => ({ ...c, notifications: 0 }));
      }
    }
  };

  return (
    <div className={styles.topbar} ref={wrap}>
      <button type="button" className={`${styles.iconBtn} ${styles.menuBtn}`} onClick={onMenu} aria-label="Open menu">
        <MenuIcon />
      </button>
      <Link href="/feed" className={styles.wordmark}>
        LOTUS
      </Link>
      <div className={styles.topActions}>
        <button type="button" className={styles.iconBtn} onClick={() => setCreating(true)} aria-label="Create post">
          <PlusIcon />
        </button>
        <button type="button" className={styles.iconBtn} onClick={() => toggle('search')} aria-label="Search" aria-expanded={panel === 'search'}>
          <SearchIcon />
        </button>
        <button type="button" className={styles.iconBtn} onClick={() => toggle('notifications')} aria-label="Notifications" aria-expanded={panel === 'notifications'}>
          <BellIcon />
          {counts.notifications > 0 && <span className={styles.dot}>{counts.notifications}</span>}
        </button>
        <button type="button" className={styles.iconBtn} onClick={() => toggle('messages')} aria-label="Messenger" aria-expanded={panel === 'messages'}>
          <ChatIcon />
          {counts.messages > 0 && <span className={styles.dot}>{counts.messages}</span>}
        </button>

        {panel === 'search' && (
          <div className={styles.popover}>
            <input
              autoFocus
              className={styles.searchInput}
              placeholder="Search people and posts"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search LOTUS"
            />
            {results && (
              <div className={styles.popList}>
                {results.people.length === 0 && results.posts.length === 0 && <p className={styles.empty}>No results for “{query}”.</p>}
                {results.people.map((p) => (
                  <Link key={p.id} href={`/profile/${p.username}`} className={styles.popRow} onClick={() => setPanel(null)}>
                    <Avatar user={p} size={36} link={false} />
                    <span>
                      <b>{p.fullName}</b>
                      <small>@{p.username}</small>
                    </span>
                  </Link>
                ))}
                {results.posts.map((p) => (
                  <Link key={p.id} href={`/feed?post=${p.id}`} className={styles.popRow} onClick={() => setPanel(null)}>
                    <Avatar user={p.author} size={36} link={false} />
                    <span>
                      <b>{p.author.fullName}</b>
                      <small className={styles.clamp}>{p.content}</small>
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}

        {panel === 'notifications' && (
          <div className={styles.popover}>
            <h4 className={styles.popTitle}>Notifications</h4>
            <div className={styles.popList}>
              {notes.length === 0 && <p className={styles.empty}>You&apos;re all caught up.</p>}
              {notes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  className={`${styles.popRow} ${n.read ? '' : styles.unread}`}
                  onClick={() => {
                    setPanel(null);
                    router.push(n.postId ? `/feed?post=${n.postId}` : n.actor ? `/profile/${n.actor.username}` : '/feed');
                  }}
                >
                  {n.actor && <Avatar user={n.actor} size={36} link={false} />}
                  <span>
                    <b>{n.actor?.fullName ?? 'LOTUS'}</b> {n.text}
                    <small>{timeAgo(n.createdAt)}</small>
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {panel === 'messages' && (
          <div className={styles.popover}>
            <h4 className={styles.popTitle}>Messenger</h4>
            <p className={styles.empty}>Messenger is coming soon.</p>
            <Link href="/messenger" className={styles.popLink} onClick={() => setPanel(null)}>
              Open Messenger
            </Link>
          </div>
        )}
      </div>

      {creating && (
        <CreatePostModal
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            bumpPosts();
            router.push('/feed');
          }}
        />
      )}
    </div>
  );
}
