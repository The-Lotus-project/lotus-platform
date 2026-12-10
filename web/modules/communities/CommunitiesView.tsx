'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { compactNumber, timeAgo } from '@/lib/lotus';
import {
  joinCommunity,
  listCommunityCards,
  listCommunityRequests,
  submitCommunityRequest,
  withdrawCommunityRequest,
  type CommunityCard,
  type CommunityVisibility,
} from '@/lib/lotus/communityApi';
import { LockIcon, PlusIcon, SearchIcon, UsersIcon } from '@/components/app/AppIcons';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import { EmptyState, ErrorState, Loading, Notice, PageHeader } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import CommunityFormModal from './CommunityFormModal';
import styles from './communities.module.css';

type Filter = 'all' | 'joined';

/**
 * Community discovery: Super Communities, every community (search, joined filter, join),
 * create (LOTUS admins) and "Request a community" (members), with your own requests.
 */
export default function CommunitiesView() {
  const { notify, creator } = useSession();
  const router = useRouter();
  const lotusAdmin = Boolean(creator?.isAdmin);
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [busy, setBusy] = useState<string | null>(null);
  const [creating, setCreating] = useState<null | 'community' | 'super'>(null);
  const [requesting, setRequesting] = useState(false);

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
  const canRequest = !lotusAdmin && myRequests.data !== null && !myRequests.loading;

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
          lotusAdmin ? (
            <div className={ui.row}>
              <button type="button" className={ui.btnGhost} onClick={() => setCreating('super')}>
                <PlusIcon /> Super Community
              </button>
              <button type="button" className={ui.btn} onClick={() => setCreating('community')}>
                <PlusIcon /> Create community
              </button>
            </div>
          ) : (
            canRequest && (
              <button type="button" className={ui.btn} onClick={() => setRequesting(true)}>
                <PlusIcon /> Request a community
              </button>
            )
          )
        }
      />

      {(myRequests.data?.length ?? 0) > 0 && (
        <section className={ui.card}>
          <h3 className={styles.sectionTitle}>Your community requests</h3>
          {myRequests.data!.map((r) => (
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
            text={lotusAdmin ? 'Create the first community for devotees to join.' : 'Ask for the first community: a LOTUS administrator reviews every request.'}
            action={
              lotusAdmin
                ? { label: 'Create a community', onClick: () => setCreating('community') }
                : canRequest
                  ? { label: 'Request a community', onClick: () => setRequesting(true) }
                  : undefined
            }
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
                text={filter === 'joined' ? 'Join a community to see its posts and members.' : 'New communities appear here once a LOTUS administrator approves them.'}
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
      {requesting && (
        <RequestModal
          onClose={() => setRequesting(false)}
          onSent={() => {
            setRequesting(false);
            myRequests.reload();
          }}
        />
      )}
    </div>
  );
}

/** A member asks for a new community; a LOTUS admin approves it and the member becomes its Community Creator. */
function RequestModal({ onClose, onSent }: { onClose: () => void; onSent: () => void }) {
  const { notify } = useSession();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [visibility, setVisibility] = useState<CommunityVisibility>('public');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    if (name.trim().length < 3) return setError('Give the community a name of at least 3 characters.');
    setSaving(true);
    setError(null);
    try {
      await submitCommunityRequest({ name, description, category, visibility, reason });
      notify('Request sent. A LOTUS administrator will review it.');
      onSent();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the request.');
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Request a community"
      onClose={onClose}
      footer={
        <>
          <button type="button" className={ui.btnGhost} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={ui.btn} onClick={send} disabled={saving}>
            {saving ? 'Sending…' : 'Send request'}
          </button>
        </>
      }
    >
      <div className={ui.stack}>
        <Notice>When a LOTUS administrator approves it, the community is created and you become its Community Creator (its admin).</Notice>
        <label className={ui.field}>
          <span className={ui.label}>Community name</span>
          <input className={ui.input} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className={ui.field}>
          <span className={ui.label}>What is it about?</span>
          <textarea className={ui.textarea} value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <div className={ui.formGrid}>
          <label className={ui.field}>
            <span className={ui.label}>Category</span>
            <input className={ui.input} value={category} maxLength={40} placeholder="Education, Kirtan, Seva…" onChange={(e) => setCategory(e.target.value)} />
          </label>
          <label className={ui.field}>
            <span className={ui.label}>Who can see posts</span>
            <select className={ui.select} value={visibility} onChange={(e) => setVisibility(e.target.value as CommunityVisibility)}>
              <option value="public">Public</option>
              <option value="private">Private (members only)</option>
            </select>
          </label>
        </div>
        <label className={ui.field}>
          <span className={ui.label}>Why should LOTUS have this community? (optional)</span>
          <textarea className={ui.textarea} value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} />
        </label>
        {error && <Notice tone="error">{error}</Notice>}
      </div>
    </Modal>
  );
}
