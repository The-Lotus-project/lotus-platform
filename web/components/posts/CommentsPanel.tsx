'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { timeAgo, type Comment } from '@/lib/lotus';
import { SendIcon, TrashIcon } from '@/components/app/AppIcons';
import Avatar from '@/components/app/Avatar';
import { useSession } from '@/components/app/SessionProvider';
import styles from './posts.module.css';

/** Comment list and box under a post. */
export default function CommentsPanel({ postId, onCountChange }: { postId: string; onCountChange: (delta: number) => void }) {
  const { api, me, notify } = useSession();
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    api
      .listComments(postId)
      .then(setComments)
      .catch(() => setComments([]));
  }, [api, postId]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const value = text.trim();
    if (!value || sending) return;
    setSending(true);
    try {
      const c = await api.addComment(postId, value);
      setComments((list) => [...(list ?? []), c]);
      setText('');
      onCountChange(1);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not post your comment.', 'error');
    } finally {
      setSending(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await api.deleteComment(id);
      setComments((list) => (list ?? []).filter((c) => c.id !== id));
      onCountChange(-1);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete the comment.', 'error');
    }
  };

  return (
    <div className={styles.comments}>
      {comments === null && <p className={styles.muted}>Loading comments…</p>}
      {comments?.map((c) => (
        <div key={c.id} className={styles.comment}>
          <Avatar user={c.author} size={34} />
          <div className={styles.bubble}>
            <b>{c.author.fullName}</b>
            <p>{c.content}</p>
          </div>
          <small className={styles.commentMeta}>
            {timeAgo(c.createdAt)}
            {c.author.id === me.id && (
              <button type="button" onClick={() => remove(c.id)} aria-label="Delete comment">
                <TrashIcon />
              </button>
            )}
          </small>
        </div>
      ))}
      <form className={styles.commentForm} onSubmit={submit}>
        <Avatar user={me} size={34} link={false} />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Write a comment…"
          maxLength={2000}
          aria-label="Write a comment"
        />
        <button type="submit" disabled={!text.trim() || sending} aria-label="Send comment">
          <SendIcon />
        </button>
      </form>
    </div>
  );
}
