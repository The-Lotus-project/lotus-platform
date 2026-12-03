'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { compactNumber, timeAgo, type CommunityPost } from '@/lib/lotus';
import { ArrowLeftIcon, ChatIcon, FlagIcon, PenIcon, SendIcon, TrashIcon, UsersIcon } from '@/components/app/AppIcons';
import ReportModal from '@/components/moderation/ReportModal';
import Avatar from '@/components/app/Avatar';
import { useSession } from '@/components/app/SessionProvider';
import { EmptyState, ErrorState, Loading, Notice } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import CommunityFormModal from './CommunityFormModal';
import styles from './communities.module.css';

type Tab = 'discussions' | 'members' | 'about';
const MAX = 2000;

/** One community: about, join / leave, discussions for members, member list, admin edit / delete. */
export default function CommunityDetailView({ id }: { id: string }) {
  const { api, me, notify, creator } = useSession();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('discussions');
  const [reporting, setReporting] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const community = useLoad(() => api.getCommunity(id), [api, id]);
  const posts = useLoad(() => api.listCommunityPosts(id), [api, id]);
  const members = useLoad(() => api.listCommunityMembers(id), [api, id]);
  const c = community.data;
  const isAdmin = Boolean(creator?.isAdmin);

  if (community.loading) return <div className={ui.card}><Loading label="Loading community" /></div>;
  if (community.error) return <div className={ui.card}><ErrorState message={community.error} onRetry={community.reload} /></div>;
  if (!c)
    return (
      <div className={ui.card}>
        <EmptyState icon={<UsersIcon />} title="Community not found" text="It may have been removed." action={{ label: 'Browse communities', href: '/groups' }} />
      </div>
    );

  const toggleJoin = async () => {
    setJoining(true);
    try {
      await api.setCommunityMembership(c.id, !c.joined);
      community.setData({ ...c, joined: !c.joined, memberCount: c.memberCount + (c.joined ? -1 : 1) });
      members.reload();
      notify(c.joined ? `You left ${c.name}.` : `Welcome to ${c.name}! 🙏`);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not update membership.', 'error');
    } finally {
      setJoining(false);
    }
  };

  const post = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    setPosting(true);
    try {
      const p = await api.addCommunityPost(c.id, draft);
      posts.setData((cur) => [p, ...(cur ?? [])]);
      setDraft('');
      notify('Discussion posted.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not post.', 'error');
    } finally {
      setPosting(false);
    }
  };

  const removePost = async (p: CommunityPost) => {
    if (!window.confirm('Delete this discussion?')) return;
    try {
      await api.deleteCommunityPost(p.id);
      posts.setData((cur) => cur?.filter((x) => x.id !== p.id) ?? cur);
      notify('Discussion deleted.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete.', 'error');
    }
  };

  const removeCommunity = async () => {
    if (!window.confirm(`Delete “${c.name}” and all its discussions? This cannot be undone.`)) return;
    try {
      await api.deleteCommunity(c.id);
      notify('Community deleted.');
      router.push('/groups');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete the community.', 'error');
    }
  };

  return (
    <div className={ui.page}>
      <Link href="/groups" className={`${ui.btnGhost} ${ui.btnSm}`} style={{ alignSelf: 'flex-start' }}>
        <ArrowLeftIcon /> All communities
      </Link>
      <section className={`${ui.card} ${styles.hero}`}>
        {c.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={c.imageUrl} alt="" className={styles.heroImg} />
        ) : (
          <div className={styles.heroImg} aria-hidden />
        )}
        <div className={styles.heroBody}>
          <div className={styles.heroText}>
            <h1 className={ui.title}>{c.name}</h1>
            <p className={ui.subtitle}>
              {compactNumber(c.memberCount)} Members {c.joined && <span className={ui.badge}>You are a member</span>}
            </p>
          </div>
          <div className={ui.row}>
            <button type="button" className={c.joined ? ui.btnGhost : ui.btn} onClick={toggleJoin} disabled={joining} aria-pressed={c.joined}>
              {joining ? 'Saving…' : c.joined ? 'Leave community' : 'Join community'}
            </button>
            {isAdmin && (
              <>
                <button type="button" className={ui.btnGhost} onClick={() => setEditing(true)}>
                  <PenIcon /> Edit
                </button>
                <button type="button" className={ui.btnDanger} onClick={removeCommunity}>
                  <TrashIcon /> Delete
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      <section className={ui.card}>
        <div className={ui.tabs} role="tablist" aria-label="Community sections">
          {(['discussions', 'members', 'about'] as Tab[]).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} className={`${ui.tab} ${tab === t ? ui.tabOn : ''}`} onClick={() => setTab(t)}>
              {t === 'discussions' ? 'Discussions' : t === 'members' ? `Members${members.data ? ` (${members.data.length})` : ''}` : 'About'}
            </button>
          ))}
        </div>

        <div style={{ marginTop: '1.6rem' }}>
          {tab === 'about' && <p className={ui.prose}>{c.description || 'No description yet.'}</p>}

          {tab === 'members' && (
            <>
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
                        <small>@{m.username}</small>
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'discussions' && (
            <div className={ui.stack}>
              {c.joined ? (
                <form className={styles.composer} onSubmit={post}>
                  <Avatar user={me} size={44} link={false} />
                  <div className={ui.field} style={{ flex: 1 }}>
                    <textarea
                      className={ui.textarea}
                      placeholder={`Start a discussion in ${c.name}…`}
                      value={draft}
                      maxLength={MAX}
                      onChange={(e) => setDraft(e.target.value)}
                      aria-label="New discussion"
                    />
                    <div className={ui.spread}>
                      <span className={ui.hint}>
                        {draft.length}/{MAX}
                      </span>
                      <button type="submit" className={ui.btn} disabled={posting || !draft.trim()}>
                        <SendIcon /> {posting ? 'Posting…' : 'Post'}
                      </button>
                    </div>
                  </div>
                </form>
              ) : (
                <Notice icon={<UsersIcon />}>Join this community to start or reply to discussions.</Notice>
              )}

              {posts.loading && <Loading label="Loading discussions" />}
              {posts.error && <ErrorState message={posts.error} onRetry={posts.reload} />}
              {posts.data?.length === 0 && <EmptyState icon={<ChatIcon />} title="No discussions yet" text="Start the first conversation in this community." />}
              <div>
                {posts.data?.map((p) => (
                  <article key={p.id} className={styles.post}>
                    <Avatar user={p.author} size={44} />
                    <div className={styles.postBody}>
                      <div className={styles.postMeta}>
                        <Link href={`/profile/${p.author.username}`}>
                          <b>{p.author.fullName}</b>
                        </Link>
                        <small>{timeAgo(p.createdAt)}</small>
                        {(p.author.id === me.id || isAdmin) && (
                          <button type="button" className={ui.iconBtn} onClick={() => removePost(p)} aria-label="Delete discussion" style={{ marginLeft: 'auto' }}>
                            <TrashIcon />
                          </button>
                        )}
                        {p.author.id !== me.id && (
                          <button
                            type="button"
                            className={ui.iconBtn}
                            onClick={() => setReporting(p.id)}
                            aria-label="Report discussion"
                            style={p.author.id === me.id || isAdmin ? undefined : { marginLeft: 'auto' }}
                          >
                            <FlagIcon />
                          </button>
                        )}
                      </div>
                      <p className={ui.prose}>{p.content}</p>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {reporting && <ReportModal targetType="community_post" targetId={reporting} onClose={() => setReporting(null)} />}
      {editing && (
        <CommunityFormModal
          community={c}
          onClose={() => setEditing(false)}
          onSaved={(saved) => {
            setEditing(false);
            community.setData(saved);
          }}
        />
      )}
    </div>
  );
}
