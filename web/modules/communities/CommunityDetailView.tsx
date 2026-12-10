'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { compactNumber, timeAgo } from '@/lib/lotus';
import {
  cancelJoinRequest,
  getCommunityInfo,
  getFeedPost,
  joinCommunity,
  listCommunityFeed,
  listCommunityMembersWithRoles,
  listSuperFeed,
  requestToJoin,
  FEED_PAGE,
  type CommunityInfo,
  type FeedPost,
} from '@/lib/lotus/communityApi';
import { ArrowLeftIcon, ChatIcon, GearIcon, LockIcon, TrashIcon, UsersIcon } from '@/components/app/AppIcons';
import Avatar from '@/components/app/Avatar';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import { EmptyState, ErrorState, Loading, Notice } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import CommunityComposer from './CommunityComposer';
import CommunityFormModal from './CommunityFormModal';
import CommunityManage from './CommunityManage';
import CommunityPostCard from './CommunityPostCard';
import styles from './communities.module.css';

type Tab = 'feed' | 'about' | 'members' | 'communities' | 'manage';

/**
 * One community: its own feed (a Super Community shows its central feed), About & Rules,
 * members, the communities grouped under a Super Community, and Manage for its moderators.
 */
export default function CommunityDetailView({ id }: { id: string }) {
  const { api, notify, creator } = useSession();
  const router = useRouter();
  const lotusAdmin = Boolean(creator?.isAdmin);
  const [tab, setTab] = useState<Tab>('feed');
  const [focus, setFocus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [askText, setAskText] = useState('');
  const info = useLoad(() => getCommunityInfo(id), [id]);
  const c = info.data;

  // ?tab=manage (from a join-request notification) and ?post=<id> (shared link).
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const t = q.get('tab');
    if (t === 'manage' || t === 'about' || t === 'members' || t === 'communities') setTab(t);
    setFocus(q.get('post'));
  }, [id]);

  if (info.loading) return <div className={ui.card}><Loading label="Loading community" /></div>;
  if (info.error) return <div className={ui.card}><ErrorState message={info.error} onRetry={info.reload} /></div>;
  if (!c)
    return (
      <div className={ui.card}>
        <EmptyState icon={<UsersIcon />} title="Community not found" text="It may have been removed." action={{ label: 'Browse communities', href: '/groups' }} />
      </div>
    );

  const isMod = lotusAdmin || c.myRole === 'admin' || c.myRole === 'moderator';
  const isAdmin = lotusAdmin || c.myRole === 'admin';
  const canSee = c.visibility === 'public' || c.joined || lotusAdmin;
  const canPost = c.joined && (c.posting === 'members' || isMod);
  const tabs: [Tab, string][] = [
    ['feed', c.isSuper ? 'Central feed' : 'Feed'],
    ['about', 'About & Rules'],
    ['members', `Members (${compactNumber(c.memberCount)})`],
    ...(c.isSuper ? ([['communities', `Communities (${c.children.length})`]] as [Tab, string][]) : []),
    ...(isMod ? ([['manage', 'Manage']] as [Tab, string][]) : []),
  ];

  const join = async () => {
    setBusy(true);
    try {
      if (c.joined) {
        if (!window.confirm(`Leave ${c.name}?`)) return;
        await joinCommunity(c.id, false);
        notify(`You left ${c.name}.`);
      } else if (c.visibility === 'private') {
        if (c.myJoinRequest) {
          await cancelJoinRequest(c.myJoinRequest.id);
          notify('Request withdrawn.');
        } else {
          setAsking(true);
          return;
        }
      } else {
        await joinCommunity(c.id, true);
        notify(`Welcome to ${c.name}! 🙏`);
      }
      info.reload();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not update membership.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const sendAsk = async () => {
    setBusy(true);
    try {
      await requestToJoin(c.id, askText);
      setAsking(false);
      setAskText('');
      notify('Request sent. A moderator will review it.');
      info.reload();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not send the request.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const removeCommunity = async () => {
    if (!window.confirm(`Delete “${c.name}” and all its posts? This cannot be undone.${c.children.length ? `\n\nThe ${c.children.length} communities grouped under it are kept and become independent.` : ''}`)) return;
    try {
      await api.deleteCommunity(c.id);
      notify('Community deleted.');
      router.push('/groups');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete the community.', 'error');
    }
  };

  const joinLabel = c.joined ? 'Leave' : c.visibility === 'private' ? (c.myJoinRequest ? 'Request sent · Withdraw' : 'Ask to join') : 'Join community';

  return (
    <div className={ui.page}>
      <Link href={c.parent ? `/groups/${c.parent.id}` : '/groups'} className={`${ui.btnGhost} ${ui.btnSm}`} style={{ alignSelf: 'flex-start' }}>
        <ArrowLeftIcon /> {c.parent ? c.parent.name : 'All communities'}
      </Link>

      <section className={`${ui.card} ${styles.hero}`}>
        {c.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={c.coverUrl} alt="" className={styles.heroImg} />
        ) : (
          <div className={styles.heroImg} aria-hidden />
        )}
        <div className={styles.heroBody}>
          {c.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={c.imageUrl} alt="" className={styles.heroLogo} />
          ) : (
            <span className={`${styles.heroLogo} ${styles.tileImgEmpty}`} aria-hidden>
              <UsersIcon />
            </span>
          )}
          <div className={styles.heroText}>
            <h1 className={ui.title}>{c.name}</h1>
            <p className={styles.badges}>
              {c.isSuper && <span className={styles.superBadge}>Super Community</span>}
              {c.visibility === 'private' && (
                <span className={`${ui.badge} ${ui.badgeGrey}`}>
                  <LockIcon /> Private
                </span>
              )}
              {c.category && <span className={`${ui.badge} ${ui.badgeGrey}`}>{c.category}</span>}
              {c.myRole && <span className={ui.badge}>{c.myRole === 'admin' ? 'You are an admin' : c.myRole === 'moderator' ? 'You are a moderator' : 'You are a member'}</span>}
            </p>
            <p className={ui.subtitle}>
              {compactNumber(c.memberCount)} members
              {c.parent && (
                <>
                  {' '}
                  · Part of <Link href={`/groups/${c.parent.id}`}>{c.parent.name}</Link>
                </>
              )}
              {c.creator && (
                <>
                  {' '}
                  · Created by <Link href={`/profile/${c.creator.username}`}>{c.creator.fullName}</Link>
                </>
              )}
            </p>
          </div>
          <div className={ui.row}>
            <button type="button" className={c.joined || c.myJoinRequest ? ui.btnGhost : ui.btn} onClick={join} disabled={busy}>
              {busy ? 'Saving…' : joinLabel}
            </button>
            {isAdmin && (
              <button type="button" className={ui.btnGhost} onClick={() => setEditing(true)}>
                <GearIcon /> Settings
              </button>
            )}
            {lotusAdmin && (
              <button type="button" className={ui.btnDanger} onClick={removeCommunity}>
                <TrashIcon /> Delete
              </button>
            )}
          </div>
        </div>
      </section>

      <section className={ui.card}>
        <div className={ui.tabs} role="tablist" aria-label="Community sections">
          {tabs.map(([t, label]) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} className={`${ui.tab} ${tab === t ? ui.tabOn : ''}`} onClick={() => setTab(t)}>
              {label}
            </button>
          ))}
        </div>
      </section>

      {tab === 'feed' &&
        (canSee ? (
          <>
            {canPost ? (
              <CommunityComposer communityId={c.id} communityName={c.name} upgraded={c.upgraded} onPosted={(pid) => setFocus(`new:${pid}`)} />
            ) : (
              <Notice icon={<UsersIcon />}>
                {!c.joined ? `Join ${c.name} to post, like and comment.` : 'In this community only moderators and admins post. You can like, comment and share.'}
              </Notice>
            )}
            {c.isSuper && (
              <p className={ui.hint}>
                The central feed shows posts made here and posts from the public communities grouped under {c.name}. Posts of private communities stay inside them.
              </p>
            )}
            <Feed c={c} focus={focus} />
          </>
        ) : (
          <section className={ui.card}>
            <EmptyState
              icon={<LockIcon />}
              title="This community is private"
              text="Only members see its posts. Ask to join and a moderator will review your request."
            />
          </section>
        ))}

      {tab === 'about' && <About c={c} />}
      {tab === 'members' && <Members c={c} />}
      {tab === 'communities' && <Children c={c} />}
      {tab === 'manage' && isMod && (
        <section className={ui.card}>
          <CommunityManage c={c} onChanged={info.reload} />
        </section>
      )}

      {asking && (
        <Modal
          title={`Ask to join ${c.name}`}
          onClose={() => setAsking(false)}
          footer={
            <>
              <button type="button" className={ui.btnGhost} onClick={() => setAsking(false)}>
                Cancel
              </button>
              <button type="button" className={ui.btn} onClick={sendAsk} disabled={busy}>
                Send request
              </button>
            </>
          }
        >
          <label className={ui.field}>
            <span className={ui.label}>A short note for the moderators (optional)</span>
            <textarea className={ui.textarea} value={askText} maxLength={300} onChange={(e) => setAskText(e.target.value)} />
          </label>
        </Modal>
      )}
      {editing && (
        <CommunityFormModal
          community={c}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            info.reload();
          }}
        />
      )}
    </div>
  );
}

/** The feed: pinned posts first, then newest first, with "Load more". */
function Feed({ c, focus }: { c: CommunityInfo; focus: string | null }) {
  const [pinned, setPinned] = useState<FeedPost[]>([]);
  const [posts, setPosts] = useState<FeedPost[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [extra, setExtra] = useState<FeedPost | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      if (c.isSuper) {
        const [own, central] = await Promise.all([listCommunityFeed(c), listSuperFeed(c.id)]);
        setPinned(own.pinned);
        const pinnedIds = new Set(own.pinned.map((p) => p.id));
        // Before the database update the central feed is not available: show the community's own posts.
        const list = c.upgraded ? central.filter((p) => !pinnedIds.has(p.id)) : own.posts;
        setPosts(list);
        setMore(c.upgraded && central.length >= 20);
      } else {
        const r = await listCommunityFeed(c);
        setPinned(r.pinned);
        setPosts(r.posts);
        setMore(c.upgraded && r.posts.length >= FEED_PAGE);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the feed.');
    }
  }, [c]);

  useEffect(() => {
    load();
  }, [load]);

  // A shared link to a post that is not on the first page: load and show it on top.
  const focusId = focus?.startsWith('new:') ? focus.slice(4) : focus;
  useEffect(() => {
    if (!focus) return;
    if (focus.startsWith('new:')) {
      load();
      return;
    }
    if (!posts || posts.some((p) => p.id === focus) || pinned.some((p) => p.id === focus)) return;
    getFeedPost(focus)
      .then((p) => p && setExtra(p))
      .catch(() => undefined);
  }, [focus, posts, pinned, load]);

  const loadMore = async () => {
    if (!posts?.length) return;
    setLoadingMore(true);
    try {
      const before = posts[posts.length - 1].createdAt;
      const next = c.isSuper && c.upgraded ? await listSuperFeed(c.id, before) : (await listCommunityFeed(c, before)).posts;
      setPosts((cur) => [...(cur ?? []), ...next.filter((p) => !p.pinnedAt || !c.isSuper)]);
      setMore(next.length >= FEED_PAGE);
    } finally {
      setLoadingMore(false);
    }
  };

  const drop = (id: string) => {
    setPosts((cur) => cur?.filter((p) => p.id !== id) ?? cur);
    setPinned((cur) => cur.filter((p) => p.id !== id));
  };
  const changed = (p: FeedPost) => {
    // Pinning moves a post between the two lists.
    if (p.pinnedAt && !pinned.some((x) => x.id === p.id)) {
      setPosts((cur) => cur?.filter((x) => x.id !== p.id) ?? cur);
      setPinned((cur) => [p, ...cur]);
    } else if (!p.pinnedAt && pinned.some((x) => x.id === p.id)) {
      setPinned((cur) => cur.filter((x) => x.id !== p.id));
      setPosts((cur) => [p, ...(cur ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    }
  };

  if (error) return <section className={ui.card}><ErrorState message={error} onRetry={load} /></section>;
  if (!posts) return <section className={ui.card}><Loading label="Loading posts" /></section>;
  const all = [...(extra && !posts.some((p) => p.id === extra.id) ? [extra] : []), ...pinned, ...posts];
  if (!all.length)
    return (
      <section className={ui.card}>
        <EmptyState icon={<ChatIcon />} title="No posts yet" text={`Start the first conversation in ${c.name}.`} />
      </section>
    );
  return (
    <div className={styles.feed}>
      {all.map((p) => (
        <CommunityPostCard key={p.id} post={p} showCommunity={c.isSuper && p.communityId !== c.id} highlight={p.id === focusId} onDeleted={drop} onChanged={changed} />
      ))}
      {more && (
        <button type="button" className={ui.btnGhost} onClick={loadMore} disabled={loadingMore} style={{ alignSelf: 'center' }}>
          {loadingMore ? 'Loading…' : 'Load more'}
        </button>
      )}
    </div>
  );
}

function About({ c }: { c: CommunityInfo }) {
  const rules = c.rules
    .split('\n')
    .map((r) => r.trim())
    .filter(Boolean);
  return (
    <section className={ui.card}>
      <div className={ui.stack}>
        <div>
          <h3 className={styles.sectionTitle}>About</h3>
          <p className={ui.prose}>{c.description || 'No description yet.'}</p>
        </div>
        <div>
          <h3 className={styles.sectionTitle}>Community rules</h3>
          {rules.length ? (
            <ol className={styles.rules}>
              {rules.map((r, i) => (
                <li key={i}>{r.replace(/^\d+[.)]\s*/, '')}</li>
              ))}
            </ol>
          ) : (
            <p className={ui.hint}>Be kind, stay on topic and follow the LOTUS Community Guidelines.</p>
          )}
        </div>
        <div className={styles.facts}>
          <span>
            <b>{c.visibility === 'private' ? 'Private' : 'Public'}</b>
            <small>{c.visibility === 'private' ? 'Only members see posts. Joining needs approval.' : 'Every LOTUS member can see posts.'}</small>
          </span>
          <span>
            <b>{c.posting === 'moderators' ? 'Moderators post' : 'Members post'}</b>
            <small>{c.posting === 'moderators' ? 'Only moderators and admins publish here.' : 'Every member can post.'}</small>
          </span>
          {c.createdAt && (
            <span>
              <b>Since {new Date(c.createdAt).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</b>
              <small>Created {timeAgo(c.createdAt)}</small>
            </span>
          )}
        </div>
        {c.creator && (
          <div>
            <h3 className={styles.sectionTitle}>Community Creator</h3>
            <Link href={`/profile/${c.creator.username}`} className={styles.member} style={{ maxWidth: '32rem' }}>
              <Avatar user={c.creator} size={44} link={false} />
              <span>
                <b>{c.creator.fullName}</b>
                <small>@{c.creator.username}</small>
              </span>
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}

function Members({ c }: { c: CommunityInfo }) {
  const members = useLoad(() => listCommunityMembersWithRoles(c.id), [c.id]);
  return (
    <section className={ui.card}>
      {members.loading && <Loading label="Loading members" />}
      {members.error && <ErrorState message={members.error} onRetry={members.reload} />}
      {members.data?.length === 0 && <EmptyState icon={<UsersIcon />} title="No members yet" text="Be the first to join." />}
      {members.data && members.data.length > 0 && (
        <div className={styles.members}>
          {members.data.map((m) => (
            <Link key={m.id} href={`/profile/${m.username}`} className={styles.member}>
              <Avatar user={m} size={40} link={false} />
              <span>
                <b>{m.fullName}</b>
                <small>
                  @{m.username}
                  {m.role !== 'member' && ` · ${m.role === 'admin' ? 'Admin' : 'Moderator'}`}
                </small>
              </span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

function Children({ c }: { c: CommunityInfo }) {
  return (
    <section className={ui.card}>
      {c.children.length === 0 ? (
        <EmptyState icon={<UsersIcon />} title="No communities grouped yet" text="Admins of this Super Community can add existing communities from Manage." />
      ) : (
        <div className={styles.grid}>
          {c.children.map((k) => (
            <Link key={k.id} href={`/groups/${k.id}`} className={`${styles.tile} ${styles.tileLink}`}>
              {k.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={k.imageUrl} alt="" className={styles.tileImg} />
              ) : (
                <span className={`${styles.tileImg} ${styles.tileImgEmpty}`} aria-hidden>
                  <UsersIcon />
                </span>
              )}
              <span className={styles.tileText}>
                <b>{k.name}</b>
                <small>
                  {compactNumber(k.memberCount)} members{k.visibility === 'private' ? ' · Private' : ''}
                </small>
              </span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
