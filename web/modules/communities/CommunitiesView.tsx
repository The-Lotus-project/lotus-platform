'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { compactNumber, type Community } from '@/lib/lotus';
import { PlusIcon, SearchIcon, UsersIcon } from '@/components/app/AppIcons';
import { useSession } from '@/components/app/SessionProvider';
import { EmptyState, ErrorState, Loading, PageHeader } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import CommunityFormModal from './CommunityFormModal';
import styles from './communities.module.css';

type Filter = 'all' | 'joined';

/** Community discovery: search, joined filter, join / leave, and create for administrators. */
export default function CommunitiesView() {
  const { api, notify, creator } = useSession();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [busy, setBusy] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 250);
    return () => clearTimeout(t);
  }, [query]);

  const list = useLoad(() => api.listAllCommunities(debounced), [api, debounced]);
  const shown = (list.data ?? []).filter((c) => filter === 'all' || c.joined);
  // No communities exist at all: show only the way to create one (no empty filters or entries).
  const none = !list.loading && !list.error && !debounced && (list.data?.length ?? 0) === 0;

  const toggle = async (c: Community) => {
    setBusy(c.id);
    try {
      await api.setCommunityMembership(c.id, !c.joined);
      list.setData((cur) => cur?.map((x) => (x.id === c.id ? { ...x, joined: !c.joined, memberCount: x.memberCount + (c.joined ? -1 : 1) } : x)) ?? cur);
      notify(c.joined ? `You left ${c.name}.` : `You joined ${c.name}.`);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not update membership.', 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={ui.page}>
      <PageHeader
        eyebrow="Connect"
        title="Communities"
        subtitle="Find devotees who share your interests: kirtan, scripture study, seva and more."
        actions={
          creator?.isAdmin && (
            <button type="button" className={ui.btn} onClick={() => setCreating(true)}>
              <PlusIcon /> Create community
            </button>
          )
        }
      />

      {none ? (
        <section className={ui.card}>
          <EmptyState
            icon={<UsersIcon />}
            title="No communities yet"
            text={creator?.isAdmin ? 'Create the first community for devotees to join.' : 'Communities will appear here as soon as a LOTUS administrator creates them.'}
            action={creator?.isAdmin ? { label: 'Create a community', onClick: () => setCreating(true) } : undefined}
          />
        </section>
      ) : (
      <section className={ui.card}>
        <div className={styles.toolbar}>
          <label className={styles.search}>
            <SearchIcon aria-hidden />
            <input
              type="search"
              className={styles.searchInput}
              placeholder="Search communities"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search communities"
            />
          </label>
          <div className={ui.tabs} role="tablist" aria-label="Filter communities">
            {(['all', 'joined'] as Filter[]).map((f) => (
              <button key={f} type="button" role="tab" aria-selected={filter === f} className={`${ui.tab} ${filter === f ? ui.tabOn : ''}`} onClick={() => setFilter(f)}>
                {f === 'all' ? 'All communities' : 'Joined'}
              </button>
            ))}
          </div>
        </div>

        {list.loading && <Loading label="Loading communities" />}
        {list.error && <ErrorState message={list.error} onRetry={list.reload} />}
        {!list.loading && !list.error && shown.length === 0 && (
          <EmptyState
            icon={<UsersIcon />}
            title={debounced ? `No communities match “${debounced}”` : filter === 'joined' ? 'You have not joined a community yet' : 'No communities yet'}
            text={
              filter === 'joined'
                ? 'Join a community to see its discussions and members.'
                : creator?.isAdmin
                  ? 'Create the first community for devotees to join.'
                  : 'LOTUS administrators will add communities soon.'
            }
            action={filter === 'joined' ? { label: 'Browse all communities', onClick: () => setFilter('all') } : undefined}
          />
        )}
        {!list.loading && shown.length > 0 && (
          <div className={styles.grid}>
            {shown.map((c) => (
              <article key={c.id} className={styles.tile}>
                <Link href={`/groups/${c.id}`} className={styles.tileLink}>
                  {c.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.imageUrl} alt="" className={styles.tileImg} />
                  ) : (
                    <span className={`${styles.tileImg} ${styles.tileImgEmpty}`} aria-hidden>
                      <UsersIcon />
                    </span>
                  )}
                  <span className={styles.tileText}>
                    <b>{c.name}</b>
                    <small>{compactNumber(c.memberCount)} Members</small>
                  </span>
                </Link>
                <button
                  type="button"
                  className={c.joined ? ui.btnSoft : ui.btn}
                  onClick={() => toggle(c)}
                  disabled={busy === c.id}
                  aria-pressed={c.joined}
                  aria-label={`${c.joined ? 'Leave' : 'Join'} ${c.name}`}
                >
                  {busy === c.id ? 'Saving…' : c.joined ? 'Joined' : 'Join'}
                </button>
              </article>
            ))}
          </div>
        )}
      </section>
      )}

      {creating && (
        <CommunityFormModal
          onClose={() => setCreating(false)}
          onSaved={(c) => {
            setCreating(false);
            router.push(`/groups/${c.id}`);
          }}
        />
      )}
    </div>
  );
}
