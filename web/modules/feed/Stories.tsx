'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { timeAgo, type StoryGroup, type StoryViewer as Viewer } from '@/lib/lotus';
import { ChevronIcon, ChevronLeftIcon, CloseIcon, EyeIcon, FlagIcon, PlusIcon, TrashIcon, VolumeIcon } from '@/components/app/AppIcons';
import Avatar from '@/components/app/Avatar';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import ReportModal from '@/components/moderation/ReportModal';
import AudioPicker, { type PickedAudio } from '@/components/media/AudioPicker';
import CreateGate from '@/components/creator/CreateGate';
import styles from './stories.module.css';

const MAX_MB = 8;
const STORY_MS = 6000;

/** "Stories" strip at the top of the Newsfeed (design reference), with add, viewer and delete. */
export default function Stories() {
  const { api, me, notify, postsVersion } = useSession();
  const [groups, setGroups] = useState<StoryGroup[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  const [canScroll, setCanScroll] = useState({ left: false, right: false });

  const load = useCallback(() => {
    setError(null);
    api
      .listStories()
      .then(setGroups)
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load stories.'));
  }, [api, postsVersion]);
  useEffect(load, [load]);

  const measure = useCallback(() => {
    const el = strip.current;
    if (!el) return;
    setCanScroll({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  }, []);
  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure, groups]);

  const scroll = (dir: 1 | -1) => strip.current?.scrollBy({ left: dir * strip.current.clientWidth * 0.8, behavior: 'smooth' });
  const mineFirst = groups?.[0]?.author.id === me.id ? groups[0] : null;

  return (
    <section className={styles.card} aria-labelledby="stories-title">
      <h2 id="stories-title" className={styles.title}>
        Stories
      </h2>
      <div className={styles.wrap}>
        <div className={styles.strip} ref={strip} onScroll={measure}>
          <button type="button" className={`${styles.story} ${styles.add}`} onClick={() => setAdding(true)} aria-label="Add to your story">
            {mineFirst ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={mineFirst.stories[mineFirst.stories.length - 1].imageUrl} alt="" className={styles.bg} />
            ) : me.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={me.avatarUrl} alt="" className={styles.bg} />
            ) : (
              <span className={`${styles.bg} ${styles.bgEmpty}`} />
            )}
            <span className={styles.ring}>
              <Avatar user={me} size={44} link={false} />
            </span>
            <span className={styles.plus} aria-hidden>
              <PlusIcon />
            </span>
            <span className={styles.name}>{mineFirst ? 'Add to story' : 'Create story'}</span>
          </button>

          {!groups && !error && [0, 1, 2, 3].map((i) => <span key={i} className={`${styles.story} ${styles.skeleton}`} aria-hidden />)}
          {error && (
            <div className={styles.error} role="alert">
              <p>{error}</p>
              <button type="button" onClick={load}>
                Try again
              </button>
            </div>
          )}
          {groups?.length === 0 && <p className={styles.empty}>No stories yet. Share a moment from your day.</p>}
          {groups?.map((g, i) => {
            const last = g.stories[g.stories.length - 1];
            return (
              <button key={g.author.id} type="button" className={styles.story} onClick={() => setViewing(i)} aria-label={`View ${g.author.fullName}'s story`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={last.imageUrl} alt="" className={styles.bg} />
                <span className={styles.ring}>
                  <Avatar user={g.author} size={44} link={false} />
                </span>
                <span className={styles.name}>{g.author.id === me.id ? 'Your story' : g.author.fullName}</span>
              </button>
            );
          })}
        </div>
        {canScroll.left && (
          <button type="button" className={`${styles.arrow} ${styles.arrowLeft}`} onClick={() => scroll(-1)} aria-label="Previous stories">
            <ChevronLeftIcon />
          </button>
        )}
        {canScroll.right && (
          <button type="button" className={styles.arrow} onClick={() => scroll(1)} aria-label="More stories">
            <ChevronIcon />
          </button>
        )}
      </div>

      {viewing !== null && groups && (
        <StoryViewer
          groups={groups}
          start={viewing}
          onClose={() => setViewing(null)}
          onDeleted={(id) => {
            const next = groups.map((g) => ({ ...g, stories: g.stories.filter((s) => s.id !== id) })).filter((g) => g.stories.length);
            setGroups(next);
            if (!next.length) setViewing(null);
            notify('Story deleted.');
          }}
        />
      )}
      {adding && (
        // Same gate as the + menu: only approved creators (and admins) add a story; others see the creator application.
        <CreateGate
          initial="story"
          onClose={() => setAdding(false)}
          onCreated={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            load();
          }}
        />
      )}
    </section>
  );
}

function StoryViewer({ groups, start, onClose, onDeleted }: { groups: StoryGroup[]; start: number; onClose: () => void; onDeleted: (id: string) => void }) {
  const { api, me, notify } = useSession();
  const [g, setG] = useState(Math.min(start, groups.length - 1));
  const [s, setS] = useState(0);
  const [paused, setPaused] = useState(false);
  const [viewers, setViewers] = useState<Viewer[] | null>(null);
  const [showViewers, setShowViewers] = useState(false);
  const [reporting, setReporting] = useState(false);
  const group = groups[Math.min(g, groups.length - 1)];
  const story = group?.stories[Math.min(s, group.stories.length - 1)];
  const own = group?.author.id === me.id;

  // Record the view (others' stories only); the owner sees the list of viewers.
  useEffect(() => {
    if (!story || own) return;
    api.markStoryViewed(story.id).catch(() => undefined);
  }, [api, story, own]);
  useEffect(() => {
    setShowViewers(false);
    setViewers(null);
  }, [story?.id]);
  const openViewers = async () => {
    if (!story) return;
    setPaused(true);
    setShowViewers(true);
    try {
      setViewers(await api.listStoryViewers(story.id));
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not load viewers.', 'error');
      setShowViewers(false);
    }
  };
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const next = useCallback(() => {
    if (s < group.stories.length - 1) setS(s + 1);
    else if (g < groups.length - 1) {
      setG(g + 1);
      setS(0);
    } else onClose();
  }, [g, s, group, groups.length, onClose]);
  const prev = () => {
    if (s > 0) setS(s - 1);
    else if (g > 0) {
      setG(g - 1);
      setS(groups[g - 1].stories.length - 1);
    }
  };

  // Auto-advance (off when the member prefers reduced motion, or while paused).
  useEffect(() => {
    if (paused || reduced) return;
    const t = setTimeout(next, STORY_MS);
    return () => clearTimeout(t);
  }, [next, paused, reduced, g, s]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') next();
      if (e.key === 'ArrowLeft') prev();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  if (!story) return null;

  const remove = async () => {
    if (!window.confirm('Delete this story?')) return;
    try {
      await api.deleteStory(story.id);
      setS(0);
      onDeleted(story.id);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not delete.', 'error');
    }
  };

  return (
    <div className={styles.viewer} role="dialog" aria-modal="true" aria-label={`${group.author.fullName}'s story`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={styles.frame}>
        <div className={styles.bars} aria-hidden>
          {group.stories.map((x, i) => (
            <span key={x.id}>
              <i className={i < s ? styles.barDone : i === s && !paused && !reduced ? styles.barRun : ''} style={{ animationDuration: `${STORY_MS}ms` }} />
            </span>
          ))}
        </div>
        <header className={styles.viewHead}>
          <Avatar user={group.author} size={36} />
          <span>
            <b>{group.author.fullName}</b>
            <small>{timeAgo(story.createdAt)}</small>
          </span>
          <button type="button" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Play' : 'Pause'} aria-pressed={paused}>
            {paused ? '▶' : '❚❚'}
          </button>
          {own && (
            <button type="button" onClick={openViewers} aria-label={`Seen by ${story.viewCount ?? 0}`} title="Who saw this">
              <EyeIcon /> <small>{story.viewCount ?? 0}</small>
            </button>
          )}
          {own && (
            <button type="button" onClick={remove} aria-label="Delete this story">
              <TrashIcon />
            </button>
          )}
          {!own && (
            <button type="button" onClick={() => (setPaused(true), setReporting(true))} aria-label="Report this story">
              <FlagIcon />
            </button>
          )}
          <button type="button" onClick={onClose} aria-label="Close" autoFocus>
            <CloseIcon />
          </button>
        </header>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={story.imageUrl} alt={story.caption || `Story by ${group.author.fullName}`} className={styles.viewImg} />
        {story.audioUrl && <StoryAudio key={story.id} src={story.audioUrl} paused={paused} />}
        {story.caption && <p className={styles.caption}>{story.caption}</p>}
        {showViewers && (
          <div className={styles.viewers} role="region" aria-label="Seen by">
            <b>Seen by</b>
            {!viewers && <small>Loading…</small>}
            {viewers?.length === 0 && <small>No one yet.</small>}
            {viewers?.map((v) => (
              <span key={v.viewer.id} className={styles.viewerRow}>
                <Avatar user={v.viewer} size={28} />
                {v.viewer.fullName}
                <small>{timeAgo(v.viewedAt)}</small>
              </span>
            ))}
            <button type="button" onClick={() => (setShowViewers(false), setPaused(false))}>
              Close
            </button>
          </div>
        )}
        {reporting && <ReportModal targetType="story" targetId={story.id} onClose={() => (setReporting(false), setPaused(false))} />}
        <button type="button" className={`${styles.nav} ${styles.navLeft}`} onClick={prev} aria-label="Previous" disabled={g === 0 && s === 0}>
          <ChevronLeftIcon />
        </button>
        <button type="button" className={`${styles.nav} ${styles.navRight}`} onClick={next} aria-label="Next">
          <ChevronIcon />
        </button>
      </div>
    </div>
  );
}

/**
 * The story's audio (own file or LOTUS library). Plays with the story and pauses with it.
 * Browsers may refuse sound until the member taps; the sound button then starts it.
 */
function StoryAudio({ src, paused }: { src: string; paused: boolean }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (paused) el.pause();
    else el.play().then(() => setBlocked(false)).catch(() => setBlocked(true));
  }, [paused, src]);
  return (
    <>
      <audio ref={ref} src={src} loop preload="auto" />
      {blocked && (
        <button type="button" className={styles.soundBtn} onClick={() => ref.current?.play().then(() => setBlocked(false)).catch(() => undefined)} aria-label="Play sound">
          <VolumeIcon /> Tap for sound
        </button>
      )}
    </>
  );
}

/** New story (photo + caption + optional audio). Also opened from the + button (Create → Story). */
export function AddStoryModal({ onClose, onAdded }: { onClose: () => void; onAdded: () => void }) {
  const { api } = useSession();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [saving, setSaving] = useState(false);
  const [audio, setAudio] = useState<PickedAudio | null>(null);
  const [audioBusy, setAudioBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!file) return setPreview(null);
    const u = URL.createObjectURL(file);
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  const pick = (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) return setError('Please choose an image.');
    if (f.size > MAX_MB * 1024 * 1024) return setError(`Images must be ${MAX_MB} MB or smaller.`);
    setError(null);
    setFile(f);
  };

  const save = async () => {
    if (!file) return setError('Choose a photo first.');
    setSaving(true);
    setError(null);
    try {
      await api.addStory(file, caption, audio?.url ?? '');
      onAdded();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not share your story.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Create story"
      onClose={onClose}
      footer={
        <>
          <button type="button" className={styles.ghostBtn} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={styles.primaryBtn} onClick={save} disabled={saving || !file || audioBusy}>
            {saving ? 'Sharing…' : 'Share story'}
          </button>
        </>
      }
    >
      <div className={styles.addBody}>
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="Story preview" className={styles.addPreview} />
        ) : null}
        <button type="button" className={preview ? styles.ghostBtn : styles.pick} onClick={() => input.current?.click()}>
          {preview ? 'Choose another photo' : 'Choose a photo'}
        </button>
        <input ref={input} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} aria-label="Story photo" />
        <label className={styles.captionField}>
          <span>Caption (optional)</span>
          <input value={caption} maxLength={200} onChange={(e) => setCaption(e.target.value)} placeholder="Hare Krishna! 🙏" />
        </label>
        <AudioPicker value={audio} onChange={setAudio} onBusy={setAudioBusy} />
        <p className={styles.hint}>Stories disappear automatically when they expire.</p>
        {error && (
          <p className={styles.formError} role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
