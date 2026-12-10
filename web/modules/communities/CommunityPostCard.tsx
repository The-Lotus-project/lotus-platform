'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { compactNumber, timeAgo } from '@/lib/lotus';
import {
  addCommunityComment,
  deleteCommunityComment,
  deleteCommunityPost,
  editCommunityPost,
  listCommunityComments,
  moderateCommunityPost,
  setCommunityLike,
  shareCommunityPost,
  type CommunityComment,
  type FeedPost,
} from '@/lib/lotus/communityApi';
import { BanIcon, ChatIcon, DotsIcon, EyeIcon, FlagIcon, LinkIcon, PenIcon, PinIcon, SendIcon, ShareIcon, TrashIcon, UsersIcon } from '@/components/app/AppIcons';
import Avatar from '@/components/app/Avatar';
import { useSession } from '@/components/app/SessionProvider';
import ReportModal from '@/components/moderation/ReportModal';
import PostText from '@/components/posts/PostText';
import { Loading } from '@/components/ui/States';
import ui from '@/components/ui/ui.module.css';
import posts from '@/components/posts/posts.module.css';
import styles from './communities.module.css';

/**
 * One community post: text, photos or a video, like, comments, share, and the
 * author's (edit, delete) and moderators' (pin, hide, delete) actions.
 * `showCommunity` labels the post with its community (Super Community central feed).
 */
export default function CommunityPostCard({
  post: initial,
  showCommunity = false,
  highlight = false,
  onChanged,
  onDeleted,
}: {
  post: FeedPost;
  showCommunity?: boolean;
  highlight?: boolean;
  onChanged?: (p: FeedPost) => void;
  onDeleted?: (id: string) => void;
}) {
  const { me, notify } = useSession();
  const [post, setPost] = useState(initial);
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(initial.content);
  const [reporting, setReporting] = useState(false);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [showComments, setShowComments] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const mine = post.author.id === me.id;
  const mod = post.viewerIsMod;

  useEffect(() => setPost(initial), [initial]);
  useEffect(() => {
    if (highlight) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [highlight]);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => !ref.current?.querySelector('[data-menu]')?.contains(e.target as Node) && setMenu(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menu]);

  const update = (p: FeedPost) => {
    setPost(p);
    onChanged?.(p);
  };

  const like = async () => {
    const prev = post;
    update({ ...post, likedByMe: !post.likedByMe, likeCount: post.likeCount + (post.likedByMe ? -1 : 1) });
    try {
      await setCommunityLike(post.id, !prev.likedByMe);
    } catch (e) {
      update(prev);
      notify(e instanceof Error ? e.message : 'Could not save your like.', 'error');
    }
  };

  const link = () => `${window.location.origin}/groups/${post.communityId}?post=${post.id}`;

  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: `${post.author.fullName} in ${post.communityName}`, text: post.content.slice(0, 120), url: link() });
      else {
        await navigator.clipboard.writeText(link());
        notify('Link copied. Share it with your friends! 🙏');
      }
    } catch {
      return; // share sheet closed
    }
    shareCommunityPost(post.id)
      .then((n) => n !== null && update({ ...post, shareCount: n }))
      .catch(() => undefined);
  };

  const copyLink = async () => {
    setMenu(false);
    try {
      await navigator.clipboard.writeText(link());
      notify('Link copied.');
    } catch {
      notify('Could not copy the link.', 'error');
    }
  };

  const saveEdit = async () => {
    try {
      await editCommunityPost(post.id, draft);
      update({ ...post, content: draft.trim(), editedAt: new Date().toISOString() });
      setEditing(false);
      notify('Post updated.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not save.', 'error');
    }
  };

  const remove = async () => {
    setMenu(false);
    if (!window.confirm(mine ? 'Delete this post? This cannot be undone.' : 'Delete this member’s post from the community? This cannot be undone.')) return;
    try {
      await deleteCommunityPost(post.id);
      notify('Post deleted.');
      onDeleted?.(post.id);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not delete the post.', 'error');
    }
  };

  const moderate = async (change: { pinned?: boolean; hidden?: boolean }) => {
    setMenu(false);
    try {
      await moderateCommunityPost(post.id, change);
      const now = new Date().toISOString();
      update({
        ...post,
        pinnedAt: change.pinned === undefined ? post.pinnedAt : change.pinned ? now : null,
        isHidden: change.hidden === undefined ? post.isHidden : change.hidden,
      });
      notify(
        change.pinned !== undefined ? (change.pinned ? 'Post pinned to the top.' : 'Post unpinned.') : change.hidden ? 'Post hidden from members.' : 'Post visible again.',
      );
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not change the post.', 'error');
    }
  };

  return (
    <article ref={ref} className={`${posts.post} ${highlight ? posts.highlight : ''}`} id={`post-${post.id}`}>
      {post.pinnedAt && (
        <p className={styles.pinnedTag}>
          <PinIcon /> Pinned
        </p>
      )}
      <header className={posts.head}>
        <Avatar user={post.author} size={52} />
        <div className={posts.who}>
          <Link href={`/profile/${post.author.username}`} className={posts.name}>
            {post.author.fullName}
          </Link>
          <small>
            {showCommunity && (
              <>
                <Link href={`/groups/${post.communityId}`} className={styles.fromCommunity}>
                  <UsersIcon /> {post.communityName}
                </Link>{' '}
                ·{' '}
              </>
            )}
            {timeAgo(post.createdAt)}
            {post.editedAt && ' · Edited'}
          </small>
        </div>
        <div className={posts.menuWrap} data-menu>
          <button type="button" className={posts.more} onClick={() => setMenu((m) => !m)} aria-label="Post options" aria-expanded={menu}>
            <DotsIcon />
          </button>
          {menu && (
            <div className={posts.menu} role="menu">
              {mine && (
                <button type="button" role="menuitem" onClick={() => (setMenu(false), setDraft(post.content), setEditing(true))}>
                  <PenIcon /> Edit post
                </button>
              )}
              <button type="button" role="menuitem" onClick={copyLink}>
                <LinkIcon /> Copy link
              </button>
              {mod && (
                <button type="button" role="menuitem" onClick={() => moderate({ pinned: !post.pinnedAt })}>
                  <PinIcon /> {post.pinnedAt ? 'Unpin' : 'Pin to top'}
                </button>
              )}
              {mod && !mine && (
                <button type="button" role="menuitem" onClick={() => moderate({ hidden: !post.isHidden })}>
                  {post.isHidden ? <EyeIcon /> : <BanIcon />} {post.isHidden ? 'Show again' : 'Hide from members'}
                </button>
              )}
              {!mine && (
                <button type="button" role="menuitem" onClick={() => (setMenu(false), setReporting(true))}>
                  <FlagIcon /> Report post
                </button>
              )}
              {(mine || mod) && (
                <button type="button" role="menuitem" className={posts.danger} onClick={remove}>
                  <TrashIcon /> Delete post
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      {post.isHidden && (
        <p className={posts.hiddenNotice} role="status">
          {mine ? 'A moderator has hidden this post. Only you and the moderators can see it.' : 'Hidden from members. Only the author and moderators can see it.'}
        </p>
      )}

      {editing ? (
        <div className={ui.stack} style={{ padding: '0 1.6rem' }}>
          <textarea className={ui.textarea} value={draft} maxLength={5000} onChange={(e) => setDraft(e.target.value)} aria-label="Edit post text" />
          <div className={ui.row}>
            <button type="button" className={`${ui.btn} ${ui.btnSm}`} onClick={saveEdit} disabled={!draft.trim() && !post.imageUrls.length && !post.videoUrl}>
              Save
            </button>
            <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <PostText text={post.content} className={posts.text} />
      )}

      {post.imageUrls.length > 0 && (
        <div className={`${posts.gallery} ${posts[`g${Math.min(post.imageUrls.length, 4)}`]}`}>
          {post.imageUrls.slice(0, 4).map((src, i) => (
            <button key={i} type="button" className={posts.shot} onClick={() => setLightbox(i)} aria-label={`Open photo ${i + 1}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" />
              {i === 3 && post.imageUrls.length > 4 && <span className={posts.moreShots}>+{post.imageUrls.length - 4}</span>}
            </button>
          ))}
        </div>
      )}
      {post.videoUrl && <video src={post.videoUrl} className={posts.postVideo} controls playsInline preload="metadata" aria-label={`Video by ${post.author.fullName}`} />}

      <div className={posts.stats}>
        <span>{post.likeCount > 0 ? `🙏 ${compactNumber(post.likeCount)}` : 'Be the first to like'}</span>
        <span>
          <button type="button" className={posts.linkish} onClick={() => setShowComments((s) => !s)}>
            {compactNumber(post.commentCount)} Comments
          </button>
          &nbsp;•&nbsp; {compactNumber(post.shareCount)} Shares
        </span>
      </div>
      <div className={posts.bar}>
        <button type="button" className={`${posts.action} ${post.likedByMe ? posts.actionOn : ''}`} onClick={like} aria-pressed={post.likedByMe}>
          <span aria-hidden>🙏</span> {post.likedByMe ? 'Liked' : 'Like'}
        </button>
        <button type="button" className={posts.action} onClick={() => setShowComments((s) => !s)} aria-expanded={showComments}>
          <ChatIcon /> Comment
        </button>
        <button type="button" className={posts.action} onClick={share}>
          <ShareIcon /> Share
        </button>
      </div>

      {showComments && (
        <Comments post={post} onCount={(d) => update({ ...post, commentCount: Math.max(0, post.commentCount + d) })} />
      )}

      {reporting && <ReportModal targetType="community_post" targetId={post.id} onClose={() => setReporting(false)} />}

      {lightbox !== null && (
        <div className={posts.lightbox} onClick={() => setLightbox(null)} role="dialog" aria-label="Photo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={post.imageUrls[lightbox]} alt="" onClick={(e) => e.stopPropagation()} />
          {post.imageUrls.length > 1 && (
            <div className={posts.lightboxNav} onClick={(e) => e.stopPropagation()}>
              <button type="button" onClick={() => setLightbox((i) => ((i ?? 0) - 1 + post.imageUrls.length) % post.imageUrls.length)} aria-label="Previous photo">
                ‹
              </button>
              <span>
                {lightbox + 1} / {post.imageUrls.length}
              </span>
              <button type="button" onClick={() => setLightbox((i) => ((i ?? 0) + 1) % post.imageUrls.length)} aria-label="Next photo">
                ›
              </button>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

function Comments({ post, onCount }: { post: FeedPost; onCount: (delta: number) => void }) {
  const { me, notify } = useSession();
  const [list, setList] = useState<CommunityComment[] | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let live = true;
    listCommunityComments(post.id)
      .then((c) => live && setList(c))
      .catch(() => live && setList([]));
    return () => {
      live = false;
    };
  }, [post.id]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setSending(true);
    try {
      const c = await addCommunityComment(post.id, text);
      setList((l) => [...(l ?? []), c]);
      setText('');
      onCount(1);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not comment.', 'error');
    } finally {
      setSending(false);
    }
  };

  const remove = async (c: CommunityComment) => {
    if (!window.confirm('Delete this comment?')) return;
    try {
      await deleteCommunityComment(c.id);
      setList((l) => l?.filter((x) => x.id !== c.id) ?? l);
      onCount(-1);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete.', 'error');
    }
  };

  return (
    <div className={styles.comments}>
      {list === null && <Loading label="Loading comments" />}
      {list?.map((c) => (
        <div key={c.id} className={styles.comment}>
          <Avatar user={c.author} size={32} />
          <div className={styles.commentBubble}>
            <Link href={`/profile/${c.author.username}`}>
              <b>{c.author.fullName}</b>
            </Link>
            <p>{c.content}</p>
            <small>{timeAgo(c.createdAt)}</small>
          </div>
          {(c.author.id === me.id || post.viewerIsMod) && (
            <button type="button" className={ui.iconBtn} onClick={() => remove(c)} aria-label="Delete comment">
              <TrashIcon />
            </button>
          )}
        </div>
      ))}
      {post.viewerIsMember || post.viewerIsMod ? (
        <form className={styles.commentForm} onSubmit={send}>
          <Avatar user={me} size={32} link={false} />
          <input className={ui.input} value={text} maxLength={1000} placeholder="Write a comment…" onChange={(e) => setText(e.target.value)} aria-label="Write a comment" />
          <button type="submit" className={ui.iconBtn} disabled={sending || !text.trim()} aria-label="Send comment">
            <SendIcon />
          </button>
        </form>
      ) : (
        <p className={ui.hint}>
          <Link href={`/groups/${post.communityId}`}>Join {post.communityName}</Link> to comment.
        </p>
      )}
    </div>
  );
}
