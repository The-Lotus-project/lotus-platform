'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { compactNumber, REACTIONS, timeAgo, type ReactionType, type Reel, type ReelComment } from '@/lib/lotus';
import { BookmarkIcon, CloseIcon, DotsIcon, FlagIcon, PenIcon, SendIcon, TrashIcon } from '@/components/app/AppIcons';
import Avatar from '@/components/app/Avatar';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import ReportModal from '@/components/moderation/ReportModal';
import ui from '@/components/ui/ui.module.css';
import styles from './reels.module.css';

type SetList = (f: (cur: Reel[] | null) => Reel[] | null) => void;

/**
 * What a member can do with a reel (16 Dec): react, save, share, edit the description, delete.
 * Each change shows at once and is undone if the database refuses it.
 */
export function useReelActions(setList: SetList) {
  const { api, notify } = useSession();
  const patch = (id: string, f: (r: Reel) => Reel) => setList((cur) => cur?.map((x) => (x.id === id ? f(x) : x)) ?? cur);
  const restore = (r: Reel) => patch(r.id, () => r);

  const react = async (r: Reel, type: ReactionType | null) => {
    const counts = { ...r.reactionCounts };
    if (r.myReaction) counts[r.myReaction] = Math.max(0, (counts[r.myReaction] ?? 1) - 1);
    if (type) counts[type] = (counts[type] ?? 0) + 1;
    patch(r.id, (x) => ({ ...x, myReaction: type, reactionCounts: counts, reactionTotal: x.reactionTotal + (type ? 1 : 0) - (x.myReaction ? 1 : 0) }));
    try {
      await api.setReelReaction(r.id, type);
    } catch (e) {
      restore(r);
      notify(e instanceof Error ? e.message : 'Could not save your reaction.', 'error');
    }
  };

  const save = async (r: Reel) => {
    const next = !r.saved;
    patch(r.id, (x) => ({ ...x, saved: next }));
    try {
      await api.setReelSaved(r.id, next);
      notify(next ? 'Saved. Find it in Settings › Reels settings.' : 'Removed from Saved reels.');
    } catch (e) {
      restore(r);
      notify(e instanceof Error ? e.message : 'Could not save the reel.', 'error');
    }
  };

  const share = async (r: Reel) => {
    const url = `${window.location.origin}/reels?r=${r.id}`;
    try {
      if (navigator.share) await navigator.share({ title: `${r.author.fullName} on LOTUS`, url });
      else {
        await navigator.clipboard.writeText(url);
        notify('Link copied.');
      }
    } catch {
      /* share sheet closed */
    }
  };

  const remove = async (r: Reel): Promise<boolean> => {
    if (!window.confirm('Delete this reel? This cannot be undone.')) return false;
    try {
      await api.deleteReel(r.id);
      setList((cur) => cur?.filter((x) => x.id !== r.id) ?? cur);
      notify('Reel deleted.');
      return true;
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not delete.', 'error');
      return false;
    }
  };

  const editCaption = async (r: Reel, caption: string) => {
    patch(r.id, (x) => ({ ...x, caption: caption.trim() }));
    try {
      await api.updateReelCaption(r.id, caption);
      notify('Description updated.');
    } catch (e) {
      restore(r);
      notify(e instanceof Error ? e.message : 'Could not update the description.', 'error');
    }
  };

  const commented = (r: Reel, delta: number) => patch(r.id, (x) => ({ ...x, commentCount: Math.max(0, x.commentCount + delta) }));

  return { react, save, share, remove, editCaption, commented };
}

/**
 * React button for a reel: shows your reaction (or Namaste) and the total. Tap to choose one of the
 * six reactions, the same as on posts; tap your current one again to take it back.
 */
export function ReelReactButton({ reel, onReact, dark = false }: { reel: Reel; onReact: (t: ReactionType | null) => void; dark?: boolean }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const mine = REACTIONS.find((r) => r.type === reel.myReaction);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);

  return (
    <div className={styles.reactWrap} ref={wrap}>
      <button
        type="button"
        className={`${dark ? styles.vAction : styles.action} ${mine ? styles.reacted : ''}`}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={mine ? `Your reaction: ${mine.label}. Change reaction` : 'React'}
      >
        <span className={styles.reactEmoji} aria-hidden>
          {mine ? mine.emoji : '🙏'}
        </span>
        <small>{reel.reactionTotal > 0 ? compactNumber(reel.reactionTotal) : 'React'}</small>
      </button>
      {open && (
        <div className={styles.reactPicker} role="menu" aria-label="Choose a reaction">
          {REACTIONS.map((r) => (
            <button
              key={r.type}
              type="button"
              role="menuitem"
              title={r.label}
              aria-label={r.label}
              className={reel.myReaction === r.type ? styles.pickOn : ''}
              onClick={() => {
                setOpen(false);
                onReact(reel.myReaction === r.type ? null : r.type);
              }}
            >
              {r.emoji}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Comments on a reel, in a panel over the bottom of the full-screen view. */
export function ReelComments({ reel, onClose, onCount }: { reel: Reel; onClose: () => void; onCount: (delta: number) => void }) {
  const { api, me, notify } = useSession();
  const [list, setList] = useState<ReelComment[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    api.listReelComments(reel.id).then(
      (l) => live && setList(l),
      (e) => live && setError(e instanceof Error ? e.message : 'Could not load comments.'),
    );
    return () => {
      live = false;
    };
  }, [api, reel.id]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      const c = await api.addReelComment(reel.id, text);
      setList((cur) => [...(cur ?? []), c]);
      setText('');
      onCount(1);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not post your comment.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (c: ReelComment) => {
    if (!window.confirm('Delete this comment?')) return;
    try {
      await api.deleteReelComment(c.id);
      setList((cur) => cur?.filter((x) => x.id !== c.id) ?? cur);
      onCount(-1);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete the comment.', 'error');
    }
  };

  return (
    <section className={styles.sheet} aria-label="Comments" onClick={(e) => e.stopPropagation()}>
      <header className={styles.sheetHead}>
        <b>Comments{list ? ` (${list.length})` : ''}</b>
        <button type="button" onClick={onClose} aria-label="Close comments">
          <CloseIcon />
        </button>
      </header>
      <div className={styles.sheetBody}>
        {!list && !error && <p className={styles.sheetNote}>Loading…</p>}
        {error && <p className={styles.sheetNote}>{error}</p>}
        {list?.length === 0 && <p className={styles.sheetNote}>No comments yet. Be the first to comment.</p>}
        {list?.map((c) => (
          <div key={c.id} className={styles.comment}>
            <Avatar user={c.author} size={32} />
            <div className={styles.commentBody}>
              <b>{c.author.fullName}</b> <small>{timeAgo(c.createdAt)}</small>
              <p>{c.body}</p>
            </div>
            {(c.author.id === me.id || reel.author.id === me.id) && (
              <button type="button" className={styles.commentDel} onClick={() => remove(c)} aria-label="Delete comment">
                <TrashIcon />
              </button>
            )}
          </div>
        ))}
      </div>
      <form className={styles.sheetForm} onSubmit={send}>
        <input ref={input} value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} placeholder="Add a comment…" aria-label="Add a comment" />
        <button type="submit" disabled={!text.trim() || busy} aria-label="Post comment">
          <SendIcon />
        </button>
      </form>
    </section>
  );
}

/**
 * The ⋯ menu of a reel (16 Dec), on the Reels page and in full screen: Edit (the description) and
 * Delete for the person who posted it; Save / Unsave and Report for everyone else.
 */
export function ReelMenu({ reel, actions, className, dark = false }: { reel: Reel; actions: ReturnType<typeof useReelActions>; className?: string; dark?: boolean }) {
  const { me } = useSession();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(reel.caption);
  const [reporting, setReporting] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const mine = reel.author.id === me.id;

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);

  return (
    <div className={className} ref={wrap}>
      <button type="button" className={dark ? styles.slideMore : styles.cardMore} onClick={() => setOpen((m) => !m)} aria-label="Reel options" aria-expanded={open}>
        <DotsIcon />
      </button>
      {open && (
        <div className={`${styles.slideMenu} ${dark ? '' : styles.cardMenu}`} role="menu">
          {mine ? (
            <>
              <button type="button" role="menuitem" onClick={() => (setOpen(false), setDraft(reel.caption), setEditing(true))}>
                <PenIcon /> Edit
              </button>
              <button type="button" role="menuitem" className={styles.danger} onClick={() => (setOpen(false), actions.remove(reel))}>
                <TrashIcon /> Delete
              </button>
            </>
          ) : (
            <>
              <button type="button" role="menuitem" onClick={() => (setOpen(false), actions.save(reel))}>
                <BookmarkIcon /> {reel.saved ? 'Unsave' : 'Save'}
              </button>
              <button type="button" role="menuitem" onClick={() => (setOpen(false), setReporting(true))}>
                <FlagIcon /> Report
              </button>
            </>
          )}
        </div>
      )}
      {editing && (
        <Modal
          title="Edit reel"
          onClose={() => setEditing(false)}
          footer={
            <>
              <button type="button" className={ui.btnGhost} onClick={() => setEditing(false)}>
                Cancel
              </button>
              <button
                type="button"
                className={ui.btn}
                onClick={() => {
                  setEditing(false);
                  actions.editCaption(reel, draft);
                }}
              >
                Save
              </button>
            </>
          }
        >
          <label className={ui.field}>
            <span className={ui.label}>Description</span>
            <textarea className={ui.textarea} value={draft} maxLength={300} onChange={(e) => setDraft(e.target.value)} placeholder="Add a description and #hashtags" />
            <span className={ui.hint}>{draft.length}/300</span>
          </label>
        </Modal>
      )}
      {reporting && <ReportModal targetType="reel" targetId={reel.id} onClose={() => setReporting(false)} />}
    </div>
  );
}
