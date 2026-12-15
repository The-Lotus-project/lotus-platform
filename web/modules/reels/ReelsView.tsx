'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { compactNumber, timeAgo, type Reel } from '@/lib/lotus';
import { FlagIcon, HeartIcon, MusicIcon, ReelsIcon, ShareIcon, TrashIcon } from '@/components/app/AppIcons';
import AudioPicker, { type PickedAudio } from '@/components/media/AudioPicker';
import ReportModal from '@/components/moderation/ReportModal';
import Avatar from '@/components/app/Avatar';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import { EmptyState, ErrorState, Loading, Notice, PageHeader } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import { useReelsAutoplay } from '@/lib/reelPrefs';
import styles from './reels.module.css';

/** Reel upload limits (15 Dec): 50 MB (the largest single file on the Supabase Free plan) and 90 seconds. */
const MAX_MB = 50;
const MAX_SECONDS = 90;
const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];

/**
 * Short devotional videos. Approved Content Creators can publish; everyone can watch, like and share.
 * 15 Dec: reels show in their original shape (never cropped or full screen) with sound always on.
 */
export default function ReelsView() {
  const { api, me, notify, postsVersion } = useSession();
  const params = useSearchParams();
  const focus = params.get('r');
  const reels = useLoad(() => api.listReels(), [api, postsVersion]);
  const [autoplay] = useReelsAutoplay();

  const ordered = (() => {
    const list = reels.data ?? [];
    const f = list.find((r) => r.id === focus);
    return f ? [f, ...list.filter((r) => r.id !== focus)] : list;
  })();

  const like = async (r: Reel) => {
    const next = !r.liked;
    reels.setData((cur) => cur?.map((x) => (x.id === r.id ? { ...x, liked: next, likeCount: x.likeCount + (next ? 1 : -1) } : x)) ?? cur);
    try {
      await api.setReelLiked(r.id, next);
    } catch (e) {
      reels.setData((cur) => cur?.map((x) => (x.id === r.id ? r : x)) ?? cur);
      notify(e instanceof Error ? e.message : 'Could not save your like.', 'error');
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

  const remove = async (r: Reel) => {
    if (!window.confirm('Delete this reel?')) return;
    try {
      await api.deleteReel(r.id);
      reels.setData((cur) => cur?.filter((x) => x.id !== r.id) ?? cur);
      notify('Reel deleted.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not delete.', 'error');
    }
  };

  return (
    <div className={ui.page}>
      <PageHeader
        bare
        hideTitle
        title="Reels"
      />
      {reels.loading && <div className={ui.card}><Loading label="Loading reels" /></div>}
      {reels.error && <div className={ui.card}><ErrorState message={reels.error} onRetry={reels.reload} /></div>}
      {!reels.loading && !reels.error && ordered.length === 0 && (
        <div className={ui.card}>
          <EmptyState icon={<ReelsIcon />} title="No reels yet" text="Approved Content Creators can share the first short video from the + button at the top." />
        </div>
      )}
      <div className={styles.feed}>
        {ordered.map((r) => (
          <ReelCard key={r.id} reel={r} autoplay={autoplay} mine={r.author.id === me.id} onLike={() => like(r)} onShare={() => share(r)} onDelete={() => remove(r)} />
        ))}
      </div>
    </div>
  );
}

/**
 * Keeps a reel's added audio (own file or LOTUS library) in step with its video:
 * it plays and pauses with the video, with sound on (see useSoundOn). The video's own
 * sound stays off while added audio plays.
 */
function useReelAudio(video: React.RefObject<HTMLVideoElement | null>, audioUrl: string | undefined, muted: boolean) {
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const v = video.current;
    const a = audio.current;
    if (!v || !a || !audioUrl) return;
    const play = () => a.play().catch(() => undefined);
    const pause = () => a.pause();
    v.addEventListener('play', play);
    v.addEventListener('pause', pause);
    if (!v.paused) play();
    return () => {
      v.removeEventListener('play', play);
      v.removeEventListener('pause', pause);
      a.pause();
    };
  }, [video, audioUrl]);
  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    a.muted = muted;
    // Sound was just allowed while the video plays: start the added audio too.
    if (!muted && video.current && !video.current.paused && a.paused) a.play().catch(() => undefined);
  }, [muted, video]);
  const element = audioUrl ? (
    <audio ref={audio} src={audioUrl} loop preload="auto" />
  ) : null;
  return { element };
}

/*
 * Sound is always on (15 Dec). Browsers only let a page play sound after the member has tapped or
 * clicked on it once; until then a reel starts silently, and the first tap anywhere turns sound on
 * for every reel. There is no mute button.
 */
let soundAllowed = false;
const soundListeners = new Set<() => void>();
function allowSound() {
  if (soundAllowed) return;
  soundAllowed = true;
  soundListeners.forEach((f) => f());
}
function useSoundOn(): boolean {
  const [on, setOn] = useState(soundAllowed);
  useEffect(() => {
    const sync = () => setOn(true);
    soundListeners.add(sync);
    const unlock = () => allowSound();
    document.addEventListener('pointerdown', unlock, { once: true });
    document.addEventListener('keydown', unlock, { once: true });
    return () => {
      soundListeners.delete(sync);
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
    };
  }, []);
  return on;
}

/** Plays with sound when the browser allows it, otherwise silently until the first tap. */
function playWithSound(el: HTMLVideoElement, soundOn: boolean, hasOwnAudio: boolean) {
  el.muted = hasOwnAudio || !soundOn;
  return el.play().catch((err: unknown) => {
    if (err instanceof DOMException && err.name === 'NotAllowedError' && !el.muted) {
      el.muted = true;
      return el.play();
    }
    throw err;
  });
}

function ReelCard({
  reel,
  autoplay,
  mine,
  onLike,
  onShare,
  onDelete,
}: {
  reel: Reel;
  autoplay: boolean;
  mine: boolean;
  onLike: () => void;
  onShare: () => void;
  onDelete: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [reporting, setReporting] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const soundOn = useSoundOn();
  const hasOwnAudio = Boolean(reel.audioUrl);
  const sound = useReelAudio(video, reel.audioUrl, !soundOn);

  // Once the member has tapped anywhere, a reel that started silently gets its sound.
  useEffect(() => {
    const el = video.current;
    if (el && soundOn && !hasOwnAudio) el.muted = false;
  }, [soundOn, hasOwnAudio]);

  // Pause when scrolled out of view. With auto-play on (Settings > Reels settings), the reel that is
  // mostly on screen plays by itself.
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (!autoplay) el.pause();
    const io = new IntersectionObserver(
      ([entry]) => {
        if (autoplay && entry.intersectionRatio >= 0.6) playWithSound(el, soundAllowed, hasOwnAudio).catch(() => undefined);
        else if (autoplay || !entry.isIntersecting) el.pause();
      },
      { threshold: [0, 0.2, 0.6] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [autoplay, hasOwnAudio]);

  // Tap the video (or the play button) to play or pause it. A tap also allows sound.
  const toggle = () => {
    const el = video.current;
    if (!el) return;
    allowSound();
    if (el.paused) playWithSound(el, true, hasOwnAudio).catch(() => setFailed(true));
    else el.pause();
  };

  return (
    <article className={styles.reel} aria-label={`Reel by ${reel.author.fullName}`}>
      <div className={styles.player}>
        <video
          ref={video}
          src={reel.videoUrl}
          className={styles.video}
          playsInline
          loop
          muted={hasOwnAudio || !soundOn}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onError={() => setFailed(true)}
          onClick={toggle}
          aria-label={reel.caption || `Video by ${reel.author.fullName}`}
        />
        {sound.element}
        {failed && <p className={styles.failed}>This video could not be played.</p>}
        {!playing && !failed && (
          <button type="button" className={styles.bigPlay} onClick={toggle} aria-label="Play">
            ▶
          </button>
        )}
        <div className={styles.controls}>
          <button type="button" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>
            {playing ? '❚❚' : '▶'}
          </button>
        </div>
        {reel.audioUrl && (
          <span className={styles.audioTag}>
            <MusicIcon aria-hidden /> Audio added
          </span>
        )}
      </div>
      <div className={styles.side}>
        <button type="button" className={`${styles.action} ${reel.liked ? styles.liked : ''}`} onClick={onLike} aria-pressed={reel.liked} aria-label={reel.liked ? 'Unlike' : 'Like'}>
          <HeartIcon />
          <small>{compactNumber(reel.likeCount)}</small>
        </button>
        <button type="button" className={styles.action} onClick={onShare} aria-label="Share">
          <ShareIcon />
          <small>Share</small>
        </button>
        {mine && (
          <button type="button" className={styles.action} onClick={onDelete} aria-label="Delete reel">
            <TrashIcon />
            <small>Delete</small>
          </button>
        )}
        {!mine && (
          <button type="button" className={styles.action} onClick={() => setReporting(true)} aria-label="Report reel">
            <FlagIcon />
            <small>Report</small>
          </button>
        )}
        {reporting && <ReportModal targetType="reel" targetId={reel.id} onClose={() => setReporting(false)} />}
      </div>
      <div className={styles.meta}>
        <Avatar user={reel.author} size={36} />
        <div className={ui.listMain}>
          <b>{reel.author.fullName}</b>
          <small>{timeAgo(reel.createdAt)}</small>
        </div>
      </div>
      {reel.caption && <p className={styles.caption}>{reel.caption}</p>}
    </article>
  );
}

/** New reel. Opened from the + button (Create → Reel) for approved Content Creators. */
export function UploadReelModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { api, notify } = useSession();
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
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    if (!VIDEO_TYPES.includes(f.type)) return setError('Please choose an MP4, WebM or MOV video.');
    if (f.size > MAX_MB * 1024 * 1024) return setError(`Videos must be ${MAX_MB} MB or smaller.`);
    const seconds = await videoSeconds(f);
    if (seconds > MAX_SECONDS + 0.5) return setError(`Reels can be up to ${MAX_SECONDS} seconds long. This video is ${Math.round(seconds)} seconds.`);
    setError(null);
    setFile(f);
  };

  const save = async () => {
    if (!file) return setError('Choose a video first.');
    setSaving(true);
    setError(null);
    try {
      await api.createReel(file, caption, audio?.url ?? '');
      notify('Your reel is live. Hare Krishna! 🙏');
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Create reel"
      onClose={onClose}
      footer={
        <>
          <button type="button" className={ui.btnGhost} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={ui.btn} onClick={save} disabled={saving || !file || audioBusy}>
            {saving ? 'Uploading…' : 'Publish reel'}
          </button>
        </>
      }
    >
      <div className={ui.stack}>
        {preview ? (
          <video src={preview} className={styles.previewVideo} controls muted playsInline />
        ) : (
          <button type="button" className={styles.pick} onClick={() => input.current?.click()}>
            <ReelsIcon />
            <span>Choose a video</span>
            <small>
              MP4, WebM or MOV · up to {MAX_MB} MB and {MAX_SECONDS} seconds
            </small>
            <small>Best: upright video, 9:16 (for example 1080 × 1920)</small>
          </button>
        )}
        {preview && (
          <button type="button" className={ui.btnGhost} onClick={() => input.current?.click()}>
            Choose another video
          </button>
        )}
        <input ref={input} type="file" accept={VIDEO_TYPES.join(',')} hidden onChange={(e) => pick(e.target.files?.[0])} aria-label="Video file" />
        <label className={ui.field}>
          <span className={ui.label}>Caption</span>
          <textarea className={ui.textarea} value={caption} maxLength={300} onChange={(e) => setCaption(e.target.value)} placeholder="Add a caption and #hashtags" />
          <span className={ui.hint}>{caption.length}/300</span>
        </label>
        <AudioPicker value={audio} onChange={setAudio} onBusy={setAudioBusy} />
        {audio && <span className={ui.hint}>The video’s own sound is replaced by this audio.</span>}
        {error && <Notice tone="error">{error}</Notice>}
      </div>
    </Modal>
  );
}

/** Length of a video file in seconds (0 when the browser cannot read it; the size limit still applies). */
function videoSeconds(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    const done = (n: number) => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(n) ? n : 0);
    };
    v.preload = 'metadata';
    v.onloadedmetadata = () => done(v.duration);
    v.onerror = () => done(0);
    v.src = url;
  });
}
