'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { compactNumber, type Reel } from '@/lib/lotus';
import { BookmarkIcon, ChatIcon, CloseIcon, DotsIcon, FlagIcon, MusicIcon, PenIcon, ShareIcon, TrashIcon } from '@/components/app/AppIcons';
import Avatar from '@/components/app/Avatar';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import ReportModal from '@/components/moderation/ReportModal';
import ui from '@/components/ui/ui.module.css';
import { ReelComments, ReelReactButton, useReelActions } from './reelParts';
import { allowSound, isSoundAllowed, playWithSound, useReelAudio, useSoundOn } from './reelSound';
import styles from './reels.module.css';

type SetList = (f: (cur: Reel[] | null) => Reel[] | null) => void;

/**
 * Full-screen Reels (16 Dec). One reel fills the screen and only that reel plays: every other
 * reel, here and on the page behind, is stopped. The uploader's name and the description sit at
 * the bottom; react, comment and share on the right; the ⋯ menu top right (Edit and Delete for
 * the uploader, Save and Report for everyone else). Scroll, swipe or use the arrow keys to move
 * to the next or previous reel.
 */
export default function ReelViewer({ reels, start, setList, onClose }: { reels: Reel[]; start: number; setList: SetList; onClose: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(start);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  // Open at the chosen reel, use the browser's full screen where it can, and stop the page from scrolling.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = start * el.clientHeight;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    let entered = false;
    const onFull = () => {
      if (document.fullscreenElement) entered = true;
      else if (entered) close.current();
    };
    document.addEventListener('fullscreenchange', onFull);
    root.current?.requestFullscreen?.().catch(() => undefined);
    return () => {
      document.removeEventListener('fullscreenchange', onFull);
      document.body.style.overflow = overflow;
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined);
    };
    // Only when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Which reel is on screen.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onScroll = () => setActive(Math.round(el.scrollTop / Math.max(1, el.clientHeight)));
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, []);

  // Arrow keys and Page Up/Down move between reels; Esc closes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = scroller.current;
      if (e.key === 'Escape' && !document.fullscreenElement) close.current();
      if (!el || (e.target as HTMLElement)?.closest?.('input, textarea')) return;
      if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        e.preventDefault();
        el.scrollBy({ top: el.clientHeight, behavior: 'smooth' });
      }
      if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        el.scrollBy({ top: -el.clientHeight, behavior: 'smooth' });
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // The last reel was deleted from here: close.
  useEffect(() => {
    if (reels.length === 0) close.current();
  }, [reels.length]);

  return (
    <div ref={root} className={styles.viewer} role="dialog" aria-modal="true" aria-label="Reels, full screen">
      <div ref={scroller} className={styles.viewerScroll}>
        {reels.map((r, i) => (
          <ViewerSlide key={r.id} reel={r} active={i === active} near={Math.abs(i - active) <= 1} setList={setList} />
        ))}
      </div>
      <button type="button" className={styles.viewerClose} onClick={onClose} aria-label="Close full screen">
        <CloseIcon />
      </button>
    </div>
  );
}

function ViewerSlide({ reel, active, near, setList }: { reel: Reel; active: boolean; near: boolean; setList: SetList }) {
  const { me } = useSession();
  const actions = useReelActions(setList);
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [menu, setMenu] = useState(false);
  const [comments, setComments] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(reel.caption);
  const [reporting, setReporting] = useState(false);
  const soundOn = useSoundOn();
  const mine = reel.author.id === me.id;
  const hasOwnAudio = Boolean(reel.audioUrl) && !reel.audioMixed;
  const sound = useReelAudio(video, hasOwnAudio ? reel.audioUrl : undefined, !soundOn);

  // Only the reel on screen plays; it starts from the beginning each time it comes on screen.
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (active) {
      el.currentTime = 0;
      playWithSound(el, isSoundAllowed(), hasOwnAudio).catch(() => undefined);
    } else {
      el.pause();
      setMenu(false);
      setComments(false);
    }
  }, [active, hasOwnAudio]);

  useEffect(() => {
    const el = video.current;
    if (el && soundOn && !hasOwnAudio) el.muted = false;
  }, [soundOn, hasOwnAudio]);

  const toggle = () => {
    const el = video.current;
    if (!el) return;
    allowSound();
    if (el.paused) playWithSound(el, true, hasOwnAudio).catch(() => undefined);
    else el.pause();
  };

  return (
    <section className={styles.slide} aria-label={`Reel by ${reel.author.fullName}`}>
      <video
        ref={video}
        src={near ? reel.videoUrl : undefined}
        className={styles.slideVideo}
        playsInline
        loop
        muted={hasOwnAudio || !soundOn}
        preload={near ? 'auto' : 'none'}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onClick={toggle}
        aria-label={reel.caption || `Video by ${reel.author.fullName}`}
      />
      {sound.element}
      {!playing && active && (
        <button type="button" className={styles.bigPlay} onClick={toggle} aria-label="Play">
          ▶
        </button>
      )}

      <div className={styles.slideInfo}>
        <Link href={`/profile/${reel.author.username}`} className={styles.slideWho}>
          <Avatar user={reel.author} size={36} />
          <b>{reel.author.fullName}</b>
        </Link>
        {reel.caption && <p className={styles.slideCaption}>{reel.caption}</p>}
        {reel.audioUrl && (
          <span className={styles.slideAudio}>
            <MusicIcon aria-hidden /> Audio added
          </span>
        )}
      </div>

      <div className={styles.slideSide}>
        <ReelReactButton reel={reel} dark onReact={(t) => actions.react(reel, t)} />
        <button type="button" className={styles.vAction} onClick={() => setComments((c) => !c)} aria-expanded={comments} aria-label="Comments">
          <ChatIcon />
          <small>{reel.commentCount > 0 ? compactNumber(reel.commentCount) : 'Comment'}</small>
        </button>
        <button type="button" className={styles.vAction} onClick={() => actions.share(reel)} aria-label="Share">
          <ShareIcon />
          <small>Share</small>
        </button>
      </div>

      <div className={styles.slideMenuWrap}>
        <button type="button" className={styles.slideMore} onClick={() => setMenu((m) => !m)} aria-label="Reel options" aria-expanded={menu}>
          <DotsIcon />
        </button>
        {menu && (
          <div className={styles.slideMenu} role="menu">
            {mine ? (
              <>
                <button type="button" role="menuitem" onClick={() => (setMenu(false), setDraft(reel.caption), setEditing(true))}>
                  <PenIcon /> Edit
                </button>
                <button type="button" role="menuitem" className={styles.danger} onClick={() => (setMenu(false), actions.remove(reel))}>
                  <TrashIcon /> Delete
                </button>
              </>
            ) : (
              <>
                <button type="button" role="menuitem" onClick={() => (setMenu(false), actions.save(reel))}>
                  <BookmarkIcon /> {reel.saved ? 'Unsave' : 'Save'}
                </button>
                <button type="button" role="menuitem" onClick={() => (setMenu(false), setReporting(true))}>
                  <FlagIcon /> Report
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {comments && <ReelComments reel={reel} onClose={() => setComments(false)} onCount={(d) => actions.commented(reel, d)} />}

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
    </section>
  );
}
