'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { compactNumber, timeAgo } from '@/lib/lotus';
import {
  joinCommunity,
  listCommunityCards,
  listCommunityRequests,
  withdrawCommunityRequest,
  type CommunityCard,
} from '@/lib/lotus/communityApi';
import { LockIcon, PlusIcon, SearchIcon, UsersIcon } from '@/components/app/AppIcons';
import { useSession } from '@/components/app/SessionProvider';
import { EmptyState, ErrorState, Loading, PageHeader } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import CreatorApplicationModal from '@/components/creator/CreatorApplicationModal';
import CommunityFormModal from './CommunityFormModal';
import styles from './communities.module.css';

type Filter = 'all' | 'joined';

/**
 * Community discovery: Super Communities, every community (search, joined filter, join) and
 * "Create community": members who completed the Content Creator form create one directly, with
 * no admin approval (file 13). Others are shown the Content Creator form first.
 * Requests sent before that change are still listed until they are answered.
 */
export default function CommunitiesView() {
  const { notify, creator, refreshCreator } = useSession();
  const router = useRouter();
  const lotusAdmin = Boolean(creator?.isAdmin);
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [busy, setBusy] = useState<string | null>(null);
  const [creating, setCreating] = useState<null | 'community' | 'super'>(null);
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 250);
    return () => clearTimeout(t);
  }, [query]);

  const list = useLoad(() => listCommunityCards(debounced), [debounced]);
  const myRequests = useLoad(() => (lotusAdmin ? Promise.resolve(null) : listCommunityRequests({ mine: true })), [lotusAdmin]);
  const all = useMemo(() => list.data ?? [], [list.data]);
  const byId = useMemo(() => new Map(all.map((c) => [c.id, c])), [all]);
  const supers = all.filter((c) => c.isSuper);
  const shown = all.filter((c) => !c.isSuper && (filter === 'all' || c.joined));
  const none = !list.loading && !list.error && !debounced && all.length === 0;
  // Creating needs a completed Content Creator form (approved automatically).
  const startCreate = (kind: 'community' | 'super') => (creator?.canPublish ? setCreating(kind) : setApplying(true));

  const toggle = async (c: CommunityCard) => {
    if (c.visibility === 'private' && !c.joined) return router.push(`/groups/${c.id}`);
    setBusy(c.id);
    try {
      await joinCommunity(c.id, !c.joined);
      list.setData((cur) => cur?.map((x) => (x.id === c.id ? { ...x, joined: !c.joined, memberCount: x.memberCount + (c.joined ? -1 : 1) } : x)) ?? cur);
      notify(c.joined ? `You left ${c.name}.` : `You joined ${c.name}.`);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not update membership.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const tile = (c: CommunityCard) => (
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
          <small>
            {compactNumber(c.memberCount)} Members
            {c.parentId && byId.get(c.parentId) ? ` · Part of ${byId.get(c.parentId)!.name}` : ''}
          </small>
          {(c.isSuper || c.visibility === 'private' || c.category) && (
            <span className={styles.tileBadges}>
              {c.isSuper && <span className={styles.superBadge}>Super Community</span>}
              {c.visibility === 'private' && (
                <span className={`${ui.badge} ${ui.badgeGrey}`}>
                  <LockIcon /> Private
                </span>
              )}
              {c.category && <span className={`${ui.badge} ${ui.badgeGrey}`}>{c.category}</span>}
            </span>
          )}
        </span>
      </Link>
      <button
        type="button"
        className={c.joined ? ui.btnSoft : ui.btn}
        onClick={() => toggle(c)}
        disabled={busy === c.id}
        aria-pressed={c.joined}
        aria-label={`${c.joined ? 'Leave' : c.visibility === 'private' ? 'Ask to join' : 'Join'} ${c.name}`}
      >
        {busy === c.id ? 'Saving…' : c.joined ? 'Joined' : c.visibility === 'private' ? 'Ask to join' : 'Join'}
      </button>
    </article>
  );

  return (
    <div className={ui.page}>
      <PageHeader
        eyebrow="Connect"
        title="Communities"
        subtitle="Find devotees who share your interests: kirtan, scripture study, seva and more."
        actions={
          <div className={ui.row}>
            <button type="button" className={ui.btnGhost} onClick={() => startCreate('super')} disabled={!creator}>
              <PlusIcon /> Super Community
            </button>
            <button type="button" className={ui.btn} onClick={() => startCreate('community')} disabled={!creator}>
              <PlusIcon /> Create community
            </button>
          </div>
        }
      />

      {(myRequests.data?.filter((r) => r.status === 'pending').length ?? 0) > 0 && (
        <section className={ui.card}>
          <h3 className={styles.sectionTitle}>Your community requests</h3>
          {myRequests.data!.filter((r) => r.status === 'pending').map((r) => (
            <div key={r.id} className={styles.requestRow}>
              <span>
                <b>{r.name}</b>
                <small className={ui.hint}>
                  {' '}
                  · sent {timeAgo(r.createdAt)}
                  {r.adminNote ? ` · “${r.adminNote}”` : ''}
                </small>
              </span>
              {r.status === 'pending' ? (
                <span className={ui.row}>
                  <span className={`${ui.badge} ${ui.badgeGrey}`}>Waiting for approval</span>
                  <button
                    type="button"
                    className={`${ui.btnGhost} ${ui.btnSm}`}
                    onClick={async () => {
                      try {
                        await withdrawCommunityRequest(r.id);
                        myRequests.reload();
                      } catch (e) {
                        notify(e instanceof Error ? e.message : 'Could not withdraw.', 'error');
                      }
                    }}
                  >
                    Withdraw
                  </button>
                </span>
              ) : r.status === 'approved' && r.communityId ? (
                <Link href={`/groups/${r.communityId}`} className={`${ui.btn} ${ui.btnSm}`}>
                  Approved · Open
                </Link>
              ) : (
                <span className={`${ui.badge} ${ui.badgeGrey}`}>Not approved</span>
              )}
            </div>
          ))}
        </section>
      )}

      {none ? (
        <section className={ui.card}>
          <EmptyState
            icon={<UsersIcon />}
            title="No communities yet"
            text="Create the first community for devotees to join. You need to complete the Content Creator form first."
            action={{ label: 'Create a community', onClick: () => startCreate('community') }}
          />
        </section>
      ) : (
        <>
          {supers.length > 0 && !debounced && (
            <section className={ui.card}>
              <h3 className={styles.sectionTitle}>Super Communities</h3>
              <p className={ui.hint} style={{ marginBottom: '1.2rem' }}>
                Networks of communities with a central feed. Every community inside keeps its own feed, members and moderators.
              </p>
              <div className={styles.grid}>{supers.map(tile)}</div>
            </section>
          )}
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
                text={filter === 'joined' ? 'Join a community to see its posts and members.' : 'Members who completed the Content Creator form can create one.'}
                action={filter === 'joined' ? { label: 'Browse all communities', onClick: () => setFilter('all') } : undefined}
              />
            )}
            {!list.loading && shown.length > 0 && <div className={styles.grid}>{shown.map(tile)}</div>}
            {debounced && supers.length > 0 && <div className={styles.grid} style={{ marginTop: '1.4rem' }}>{supers.map(tile)}</div>}
          </section>
        </>
      )}

      {creating && (
        <CommunityFormModal
          superDefault={creating === 'super'}
          onClose={() => setCreating(null)}
          onSaved={(id) => {
            setCreating(null);
            router.push(`/groups/${id}`);
          }}
        />
      )}
      {applying && (
        <CreatorApplicationModal
          application={creator?.application ?? null}
          onClose={() => setApplying(false)}
          onSubmitted={() => refreshCreator().catch(() => undefined)}
        />
      )}
    </div>
  );
}
