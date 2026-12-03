'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { LIMITS, timeAgo, type Comment } from '@/lib/lotus';
import { FlagIcon, PenIcon, SendIcon, TrashIcon } from '@/components/app/AppIcons';
import Avatar from '@/components/app/Avatar';
import { useSession } from '@/components/app/SessionProvider';
import ReportModal from '@/components/moderation/ReportModal';
import styles from './posts.module.css';

/**
 * Comments under a post: newest page first with "View earlier comments",
 * one level of replies, edit and delete your own, and the post's author can
 * remove comments on their post. Loading errors are shown with a retry,
 * never as an empty list.
 */
export default function CommentsPanel({
  postId,
  postAuthorId,
  onCountChange,
}: {
  postId: string;
  postAuthorId: string;
  onCountChange: (delta: number) => void;
}) {
  const { api, me, notify } = useSession();
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [older, setOlder] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [reporting, setReporting] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const load = useCallback(() => {
    setError(null);
    api
      .listComments(postId)
      .then((page) => {
        setComments(page.comments);
        setOlder(page.olderCursor);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load comments.'));
  }, [api, postId]);
  useEffect(load, [load]);

  const loadOlder = async () => {
    if (!older) return;
    setLoadingOlder(true);
    try {
      const page = await api.listComments(postId, { before: older });
      setComments((cur) => [...page.comments, ...(cur ?? [])]);
      setOlder(page.olderCursor);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not load earlier comments.', 'error');
    } finally {
      setLoadingOlder(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const value = text.trim();
    if (!value || sending) return;
    setSending(true);
    try {
      const c = await api.addComment(postId, value, replyTo?.id ?? null);
      setComments((list) => [...(list ?? []), c]);
      setText('');
      setReplyTo(null);
      onCountChange(1);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not post your comment.', 'error');
    } finally {
      setSending(false);
    }
  };

  const saveEdit = async () => {
    if (!editing) return;
    try {
      const c = await api.updateComment(editing.id, editing.text);
      setComments((list) => (list ?? []).map((x) => (x.id === c.id ? c : x)));
      setEditing(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save your comment.', 'error');
    }
  };

  const remove = async (c: Comment) => {
    if (!window.confirm('Delete this comment?')) return;
    try {
      await api.deleteComment(c.id);
      // Replies go with their comment.
      const gone = (comments ?? []).filter((x) => x.id === c.id || x.parentId === c.id).length;
      setComments((list) => (list ?? []).filter((x) => x.id !== c.id && x.parentId !== c.id));
      onCountChange(-gone);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete the comment.', 'error');
    }
  };

  const top = (comments ?? []).filter((c) => !c.parentId || !(comments ?? []).some((p) => p.id === c.parentId));
  const repliesOf = (id: string) => (comments ?? []).filter((c) => c.parentId === id);

  const row = (c: Comment, isReply = false) => {
    const mine = c.author.id === me.id;
    const canDelete = mine || postAuthorId === me.id;
    return (
      <div key={c.id} className={`${styles.comment} ${isReply ? styles.reply : ''}`}>
        <Avatar user={c.author} size={isReply ? 28 : 34} />
        <div className={styles.commentBody}>
          {editing?.id === c.id ? (
            <div className={styles.bubble}>
              <textarea
                className={styles.editBox}
                value={editing.text}
                maxLength={LIMITS.comment}
                onChange={(e) => setEditing({ id: c.id, text: e.target.value })}
                aria-label="Edit comment"
                rows={2}
                autoFocus
              />
              <span className={styles.commentActions}>
                <button type="button" onClick={saveEdit} disabled={!editing.text.trim()}>
                  Save
                </button>
                <button type="button" onClick={() => setEditing(null)}>
                  Cancel
                </button>
              </span>
            </div>
          ) : (
            <div className={styles.bubble}>
              <b>{c.author.fullName}</b>
              <p>{c.content}</p>
            </div>
          )}
          <span className={styles.commentActions}>
            <small>
              {timeAgo(c.createdAt)}
              {c.editedAt && ' · Edited'}
            </small>
            {!isReply && (
              <button type="button" onClick={() => setReplyTo(c)}>
                Reply
              </button>
            )}
            {mine && editing?.id !== c.id && (
              <button type="button" onClick={() => setEditing({ id: c.id, text: c.content })} aria-label="Edit comment">
                <PenIcon />
              </button>
            )}
            {canDelete && (
              <button type="button" className={styles.danger} onClick={() => remove(c)} aria-label="Delete comment">
                <TrashIcon />
              </button>
            )}
            {!mine && (
              <button type="button" onClick={() => setReporting(c.id)} aria-label="Report comment">
                <FlagIcon />
              </button>
            )}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className={styles.comments}>
      {comments === null && !error && <p className={styles.muted}>Loading comments…</p>}
      {error && (
        <p className={styles.muted} role="alert">
          {error}{' '}
          <button type="button" className={styles.linkish} onClick={load}>
            Try again
          </button>
        </p>
      )}
      {older && (
        <button type="button" className={styles.linkish} onClick={loadOlder} disabled={loadingOlder}>
          {loadingOlder ? 'Loading…' : 'View earlier comments'}
        </button>
      )}
      {comments?.length === 0 && <p className={styles.muted}>No comments yet. Be the first to share a kind word.</p>}
      {top.map((c) => (
        <div key={c.id}>
          {row(c)}
          {repliesOf(c.id).map((r) => row(r, true))}
        </div>
      ))}
      {replyTo && (
        <p className={styles.muted}>
          Replying to <b>{replyTo.author.fullName}</b>{' '}
          <button type="button" className={styles.linkish} onClick={() => setReplyTo(null)}>
            Cancel
          </button>
        </p>
      )}
      <form className={styles.commentForm} onSubmit={submit}>
        <Avatar user={me} size={34} link={false} />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={replyTo ? `Reply to ${replyTo.author.fullName}…` : 'Write a comment…'}
          maxLength={LIMITS.comment}
          aria-label={replyTo ? 'Write a reply' : 'Write a comment'}
        />
        <button type="submit" disabled={!text.trim() || sending} aria-label="Send comment">
          <SendIcon />
        </button>
      </form>
      {reporting && <ReportModal targetType="comment" targetId={reporting} onClose={() => setReporting(null)} />}
    </div>
  );
}
