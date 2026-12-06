'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import Avatar from '@/components/app/Avatar';
import { useSession } from '@/components/app/SessionProvider';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import type { AdminPost, AdminPostFilter } from '@/lib/lotus';
import { AnnouncementsPanel, FeedbackPanel, ReportsPanel } from './AdminPanels';
import panel from './panel.module.css';

type Tab = 'posts' | 'reports' | 'announcements' | 'feedback';
const TABS: { id: Tab; label: string; text: string }[] = [
  { id: 'posts', label: 'Posts', text: 'Every post on LOTUS. Hide a post to take it off the Feed (its author still sees it), publish it again, or delete it.' },
  { id: 'reports', label: 'Reports', text: 'Content members reported. Hide or delete it, or dismiss the report. The reporter is told the outcome.' },
  { id: 'announcements', label: 'Announcements', text: 'What the Announcement section of the right sidebar shows, and when.' },
  { id: 'feedback', label: 'Feedback', text: 'Ideas, problems and praise sent from the Feedback page.' },
];

/** Admin Panel → Content: posts, reported content, announcements and member feedback (existing workflows). */
export default function ContentView() {
  const [tab, setTab] = useState<Tab>('posts');
  const current = TABS.find((t) => t.id === tab)!;
  return (
    <div className={panel.page}>
      <header className={panel.pageHead}>
        <div>
          <h1>Content</h1>
          <p>{current.text}</p>
        </div>
      </header>
      <nav className={panel.segs} aria-label="Content sections">
        {TABS.map((t) => (
          <button key={t.id} type="button" className={`${ui.tab} ${tab === t.id ? ui.tabOn : ''}`} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>
      {tab === 'posts' && <PostsPanel />}
      {tab === 'reports' && <ReportsPanel />}
      {tab === 'announcements' && <AnnouncementsPanel />}
      {tab === 'feedback' && <FeedbackPanel />}
    </div>
  );
}

const FILTERS: { id: AdminPostFilter; label: string }[] = [
  { id: 'all', label: 'All posts' },
  { id: 'published', label: 'Published' },
  { id: 'hidden', label: 'Hidden' },
];
const VISIBILITY: Record<string, string> = { public: 'Public', friends: 'Soulmates', private: 'Only me' };
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

function PostsPanel() {
  const { api, notify } = useSession();
  const [filter, setFilter] = useState<AdminPostFilter>('all');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const first = useLoad(() => api.listAdminPosts(filter, search, null), [api, filter, search]);
  const [more, setMore] = useState<{ posts: AdminPost[]; cursor: string | null } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const posts = [...(first.data?.posts ?? []), ...(more?.posts ?? [])];
  const cursor = more ? more.cursor : first.data?.olderCursor ?? null;

  const reset = () => setMore(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    reset();
    setSearch(query.trim());
  };
  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const page = await api.listAdminPosts(filter, search, cursor);
      setMore((m) => ({ posts: [...(m?.posts ?? []), ...page.posts], cursor: page.olderCursor }));
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not load more posts.', 'error');
    } finally {
      setLoadingMore(false);
    }
  };
  const changed = (id: string, change: Partial<AdminPost> | null) => {
    const apply = (list: AdminPost[]) => (change ? list.map((p) => (p.id === id ? { ...p, ...change } : p)) : list.filter((p) => p.id !== id));
    first.setData((d) => (d ? { ...d, posts: apply(d.posts) } : d));
    setMore((m) => (m ? { ...m, posts: apply(m.posts) } : m));
  };

  return (
    <section className={panel.page} aria-label="Posts">
      <div className={panel.toolbar}>
        <div className={panel.segs} role="group" aria-label="Filter posts">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`${ui.tab} ${filter === f.id ? ui.tabOn : ''}`}
              aria-pressed={filter === f.id}
              onClick={() => {
                reset();
                setFilter(f.id);
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
        <form onSubmit={submit} role="search" style={{ display: 'flex', gap: '0.8rem', flex: '1 1 28rem' }}>
          <label htmlFor="post-search" className="sr-only">
            Search posts
          </label>
          <input id="post-search" className={ui.input} type="search" value={query} maxLength={80} placeholder="Search post text" onChange={(e) => setQuery(e.target.value)} />
          <button type="submit" className={`${ui.btn} ${ui.btnSm}`}>
            Search
          </button>
        </form>
      </div>

      {first.loading && (
        <div className={panel.card}>
          <Loading label="Loading posts" />
        </div>
      )}
      {first.error && <ErrorState message={first.error} onRetry={first.reload} />}
      {!first.loading && !first.error && posts.length === 0 && (
        <div className={panel.card}>
          <EmptyState title={search ? 'No posts match' : filter === 'hidden' ? 'No hidden posts' : 'No posts yet'} />
        </div>
      )}
      <div className={panel.postList}>
        {posts.map((p) => (
          <PostRow key={p.id} post={p} onChanged={(c) => changed(p.id, c)} />
        ))}
      </div>
      {cursor && !first.loading && (
        <p style={{ textAlign: 'center' }}>
          <button type="button" className={ui.btnGhost} onClick={loadMore} disabled={loadingMore}>
            {loadingMore ? 'Loading…' : 'Load older posts'}
          </button>
        </p>
      )}
    </section>
  );
}

function PostRow({ post: p, onChanged }: { post: AdminPost; onChanged: (c: Partial<AdminPost> | null) => void }) {
  const { api, notify } = useSession();
  const [busy, setBusy] = useState(false);
  const hidden = !!p.hiddenAt;

  const act = async (action: 'hide' | 'unhide' | 'delete') => {
    if (action === 'delete' && !window.confirm('Delete this post permanently? This cannot be undone.')) return;
    if (action === 'hide' && !window.confirm('Hide this post? It leaves the Feed for everyone except its author. You can publish it again later.')) return;
    setBusy(true);
    try {
      await api.moderateContent('post', p.id, action);
      if (action === 'delete') onChanged(null);
      else onChanged({ hiddenAt: action === 'hide' ? new Date().toISOString() : null });
      notify(action === 'delete' ? 'Post deleted.' : action === 'hide' ? 'Post hidden.' : 'Post published again.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'That did not work. Please try again.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className={panel.post} aria-label={`Post by ${p.author?.fullName ?? 'a member'}`}>
      <div className={panel.postHead}>
        {p.author && <Avatar user={p.author} size={40} link={!!p.author.username} />}
        <div className={panel.postWho}>
          <b>{p.author?.fullName ?? 'Deleted member'}</b>
          <small>
            {p.author?.username ? `@${p.author.username} · ` : ''}
            {when(p.createdAt)}
            {p.editedAt ? ' · edited' : ''}
          </small>
        </div>
        <span className={`${panel.pill} ${panel.pillGrey}`}>{VISIBILITY[p.visibility] ?? p.visibility}</span>
        <span className={`${panel.pill} ${hidden ? panel.pillOff : ''}`}>{hidden ? 'Hidden' : 'Published'}</span>
      </div>
      {p.content && <p className={panel.postText}>{p.content}</p>}
      {p.imageUrls.length > 0 && (
        <div className={panel.thumbs}>
          {p.imageUrls.slice(0, 4).map((src) =>
            /^https:\/\//.test(src) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={src} src={src} alt="" loading="lazy" />
            ) : null,
          )}
          {p.imageUrls.length > 4 && <span className={ui.hint}>+{p.imageUrls.length - 4} more</span>}
        </div>
      )}
      <div className={panel.postActions}>
        {hidden ? (
          <button type="button" className={`${ui.btn} ${ui.btnSm}`} onClick={() => act('unhide')} disabled={busy}>
            Publish again
          </button>
        ) : (
          <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => act('hide')} disabled={busy}>
            Hide
          </button>
        )}
        <button type="button" className={`${ui.btnDanger} ${ui.btnSm}`} onClick={() => act('delete')} disabled={busy}>
          Delete
        </button>
        <Link href={`/feed?post=${p.id}`} className={ui.hint} style={{ marginLeft: 'auto' }}>
          Open on LOTUS
        </Link>
      </div>
    </article>
  );
}
