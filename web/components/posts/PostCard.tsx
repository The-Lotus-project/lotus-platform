'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { compactNumber, REACTIONS, timeAgo, type Post, type ReactionType } from '@/lib/lotus';
import { ChatIcon, DotsIcon, FlagIcon, GlobeIcon, LinkIcon, LockIcon, PenIcon, ShareIcon, TrashIcon, UserIcon, UsersIcon } from '@/components/app/AppIcons';
import Avatar from '@/components/app/Avatar';
import { useSession } from '@/components/app/SessionProvider';
import ReportModal from '@/components/moderation/ReportModal';
import CommentsPanel from './CommentsPanel';
import CreatePostModal from './CreatePostModal';
import PostText from './PostText';
import styles from './posts.module.css';

const SUMMARY_ORDER: ReactionType[] = ['like', 'love', 'wow', 'om', 'lotus', 'namaste'];
const AUDIENCE = {
  public: { label: 'Public', Icon: GlobeIcon },
  friends: { label: 'Soulmates', Icon: UsersIcon },
  only_me: { label: 'Only me', Icon: LockIcon },
} as const;

/**
 * One post with gallery, reactions, comments and share.
 * `variant="compact"` is the slimmer list used on the Profile page.
 */
export default function PostCard({
  post: initial,
  variant = 'feed',
  highlight = false,
  onDeleted,
}: {
  post: Post;
  variant?: 'feed' | 'compact';
  highlight?: boolean;
  onDeleted?: (id: string) => void;
}) {
  const { api, me, notify } = useSession();
  const [post, setPost] = useState(initial);
  const [menu, setMenu] = useState(false);
  const [picker, setPicker] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [editing, setEditing] = useState(false);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [reporting, setReporting] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const pickerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mine = post.author.id === me.id;

  useEffect(() => setPost(initial), [initial]);

  useEffect(() => {
    if (highlight) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [highlight]);

  useEffect(() => {
    if (lightbox === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null);
      if (e.key === 'ArrowRight') setLightbox((i) => ((i ?? 0) + 1) % post.imageUrls.length);
      if (e.key === 'ArrowLeft') setLightbox((i) => ((i ?? 0) - 1 + post.imageUrls.length) % post.imageUrls.length);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [lightbox, post.imageUrls.length]);

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => !ref.current?.querySelector('[data-menu]')?.contains(e.target as Node) && setMenu(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menu]);

  const react = async (type: ReactionType | null) => {
    setPicker(false);
    const prev = post;
    const counts = { ...post.reactionCounts };
    if (post.myReaction) counts[post.myReaction] = Math.max(0, (counts[post.myReaction] ?? 1) - 1);
    if (type) counts[type] = (counts[type] ?? 0) + 1;
    setPost({
      ...post,
      myReaction: type,
      reactionCounts: counts,
      reactionTotal: post.reactionTotal + (type ? 1 : 0) - (post.myReaction ? 1 : 0),
    });
    try {
      await api.setReaction(post.id, type);
    } catch (e) {
      setPost(prev);
      notify(e instanceof Error ? e.message : 'Could not save your reaction.', 'error');
    }
  };

  const link = () => `${window.location.origin}/feed?post=${post.id}`;

  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: `${post.author.fullName} on LOTUS`, text: post.content.slice(0, 120), url: link() });
      else {
        await navigator.clipboard.writeText(link());
        notify('Link copied. Share it with your friends! 🙏');
      }
    } catch {
      return; // share sheet closed
    }
    // Counted once per member by the database; show the real count it returns.
    api
      .sharePost(post.id)
      .then((n) => setPost((p) => ({ ...p, shareCount: n })))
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

  const remove = async () => {
    setMenu(false);
    if (!window.confirm('Delete this post? This cannot be undone.')) return;
    try {
      await api.deletePost(post.id);
      notify('Post deleted.');
      onDeleted?.(post.id);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not delete the post.', 'error');
    }
  };

  const icons = SUMMARY_ORDER.filter((t) => (post.reactionCounts[t] ?? 0) > 0).slice(0, 5);
  const compact = variant === 'compact';
  const namaste = REACTIONS.find((r) => r.type === (post.myReaction ?? 'namaste'))!;

  const openPicker = () => {
    if (pickerTimer.current) clearTimeout(pickerTimer.current);
    pickerTimer.current = setTimeout(() => setPicker(true), 350);
  };
  const closePicker = () => {
    if (pickerTimer.current) clearTimeout(pickerTimer.current);
    pickerTimer.current = setTimeout(() => setPicker(false), 250);
  };

  return (
    <article ref={ref} className={`${compact ? styles.compact : styles.post} ${highlight ? styles.highlight : ''}`} id={`post-${post.id}`}>
      <header className={styles.head}>
        <Avatar user={post.author} size={compact ? 48 : 60} ring={!compact} />
        <div className={styles.who}>
          <Link href={`/profile/${post.author.username}`} className={compact ? styles.nameDark : styles.name}>
            {post.author.fullName}
          </Link>
          <small>
            {timeAgo(post.createdAt)}
            {post.editedAt && ' · Edited'}
            {(() => {
              const a = AUDIENCE[post.visibility] ?? AUDIENCE.public;
              return (
                <span className={styles.audience} title={`Audience: ${a.label}`} aria-label={`Audience: ${a.label}`}>
                  · <a.Icon />
                </span>
              );
            })()}
          </small>
        </div>
        <div className={styles.menuWrap} data-menu>
          <button type="button" className={styles.more} onClick={() => setMenu((m) => !m)} aria-label="Post options" aria-expanded={menu}>
            <DotsIcon />
          </button>
          {menu && (
            <div className={styles.menu} role="menu">
              {mine && (
                <button type="button" role="menuitem" onClick={() => (setMenu(false), setEditing(true))}>
                  <PenIcon /> Edit post
                </button>
              )}
              <button type="button" role="menuitem" onClick={copyLink}>
                <LinkIcon /> Copy link
              </button>
              {!mine && (
                <Link href={`/profile/${post.author.username}`} role="menuitem">
                  <UserIcon /> View profile
                </Link>
              )}
              {!mine && (
                <button type="button" role="menuitem" onClick={() => (setMenu(false), setReporting(true))}>
                  <FlagIcon /> Report post
                </button>
              )}
              {mine && (
                <button type="button" role="menuitem" className={styles.danger} onClick={remove}>
                  <TrashIcon /> Delete post
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      {post.isHidden && mine && (
        <p className={styles.hiddenNotice} role="status">
          A LOTUS moderator has hidden this post. Only you can see it.
        </p>
      )}

      <PostText text={post.content} className={compact ? styles.textCompact : styles.text} />

      {post.imageUrls.length > 0 && (
        <div className={`${styles.gallery} ${styles[`g${Math.min(post.imageUrls.length, 4)}`]}`}>
          {post.imageUrls.slice(0, 4).map((src, i) => (
            <button key={i} type="button" className={styles.shot} onClick={() => setLightbox(i)} aria-label={`Open photo ${i + 1}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" />
              {i === 3 && post.imageUrls.length > 4 && <span className={styles.moreShots}>+{post.imageUrls.length - 4}</span>}
            </button>
          ))}
        </div>
      )}

      {post.videoUrl && (
        <video src={post.videoUrl} className={styles.postVideo} controls playsInline preload="metadata" aria-label={`Video by ${post.author.fullName}`} />
      )}

      <div className={compact ? styles.statsCompact : styles.stats}>
        <button type="button" className={styles.reactSummary} onClick={() => setPicker((p) => !p)} aria-label="Reactions">
          {icons.map((t) => {
            const r = REACTIONS.find((x) => x.type === t)!;
            return (
              <i key={t} style={{ background: r.color }} title={`${r.label}: ${post.reactionCounts[t]}`}>
                {r.emoji}
              </i>
            );
          })}
          <em>{post.reactionTotal > 0 ? compactNumber(post.reactionTotal) : 'Be the first to react'}</em>
        </button>
        <span>
          <button type="button" className={styles.linkish} onClick={() => setShowComments((s) => !s)}>
            {compactNumber(post.commentCount)} Comments
          </button>
          &nbsp;•&nbsp; {compactNumber(post.shareCount)} Shares
        </span>
      </div>

      <div className={compact ? styles.barCompact : styles.bar}>
        <div className={styles.reactWrap} onMouseEnter={openPicker} onMouseLeave={closePicker}>
          <button
            type="button"
            className={`${styles.action} ${post.myReaction ? styles.actionOn : ''}`}
            onClick={() => react(post.myReaction ? null : 'namaste')}
            aria-pressed={!!post.myReaction}
          >
            <span aria-hidden>{namaste.emoji}</span> {post.myReaction ? namaste.label : 'Namaste'}
          </button>
          {picker && (
            <div className={styles.picker} role="menu" aria-label="Choose a reaction">
              {REACTIONS.map((r) => (
                <button
                  key={r.type}
                  type="button"
                  title={r.label}
                  aria-label={r.label}
                  className={post.myReaction === r.type ? styles.pickOn : ''}
                  onClick={() => react(post.myReaction === r.type ? null : r.type)}
                >
                  {r.emoji}
                </button>
              ))}
            </div>
          )}
        </div>
        <button type="button" className={styles.action} onClick={() => setShowComments((s) => !s)} aria-expanded={showComments}>
          <ChatIcon /> Comment
        </button>
        <button type="button" className={styles.action} onClick={share}>
          <ShareIcon /> Share
        </button>
      </div>

      {showComments && (
        <CommentsPanel
          postId={post.id}
          postAuthorId={post.author.id}
          onCountChange={(delta) => setPost((p) => ({ ...p, commentCount: Math.max(0, p.commentCount + delta) }))}
        />
      )}

      {editing && (
        <CreatePostModal
          editPost={post}
          onClose={() => setEditing(false)}
          onCreated={(updated) => {
            setPost(updated);
            setEditing(false);
          }}
        />
      )}

      {reporting && <ReportModal targetType="post" targetId={post.id} onClose={() => setReporting(false)} />}

      {lightbox !== null && (
        <div className={styles.lightbox} onClick={() => setLightbox(null)} role="dialog" aria-label="Photo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={post.imageUrls[lightbox]} alt="" onClick={(e) => e.stopPropagation()} />
          {post.imageUrls.length > 1 && (
            <div className={styles.lightboxNav} onClick={(e) => e.stopPropagation()}>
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
