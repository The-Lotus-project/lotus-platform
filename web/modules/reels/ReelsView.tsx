'use client';

import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { compactNumber, timeAgo, type Reel } from '@/lib/lotus';
import { ChevronLeftIcon, CloseIcon, ExpandIcon, FlagIcon, HeartIcon, MusicIcon, MuteIcon, ReelsIcon, ShareIcon, TrashIcon, VolumeIcon } from '@/components/app/AppIcons';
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

/** Short devotional videos. Approved Content Creators can publish; everyone can watch (tap for full screen), like and share. */
export default function ReelsView() {
  const { api, me, notify, postsVersion } = useSession();
  const params = useSearchParams();
  const focus = params.get('r');
  const reels = useLoad(() => api.listReels(), [api, postsVersion]);
  const [autoplay] = useReelsAutoplay();
  // The reel shown full screen (index into the list), or null.
  const [full, setFull] = useState<number | null>(null);
  const closeFull = useCallback(() => setFull(null), []);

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
        {ordered.map((r, i) => (
          <ReelCard key={r.id} reel={r} autoplay={autoplay && full === null} mine={r.author.id === me.id} onOpen={() => setFull(i)} onLike={() => like(r)} onShare={() => share(r)} onDelete={() => remove(r)} />
        ))}
      </div>
      {full !== null && ordered[full] && (
        <ReelFullscreen reels={ordered} index={full} onIndex={setFull} onClose={closeFull} onLike={like} onShare={share} />
      )}
    </div>
  );
}

/**
 * Keeps a reel's added audio (own file or LOTUS library) in step with its video:
 * it plays and pauses with the video, and the mute button controls it. The video's own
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
    if (audio.current) audio.current.muted = muted;
  }, [muted]);
  const element = audioUrl ? (
    <audio ref={audio} src={audioUrl} loop preload="auto" />
  ) : null;
  return { element, videoMuted: audioUrl ? true : muted };
}

function ReelCard({
  reel,
  autoplay,
  mine,
  onOpen,
  onLike,
  onShare,
  onDelete,
}: {
  reel: Reel;
  autoplay: boolean;
  mine: boolean;
  onOpen: () => void;
  onLike: () => void;
  onShare: () => void;
  onDelete: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [reporting, setReporting] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [failed, setFailed] = useState(false);
  const sound = useReelAudio(video, reel.audioUrl, muted);

  // Pause when scrolled out of view. With auto-play on (Settings > Reels settings), the reel that is
  // mostly on screen plays by itself, muted as browsers require; tap the speaker for sound.
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (!autoplay) el.pause();
    const io = new IntersectionObserver(
      ([entry]) => {
        if (autoplay && entry.intersectionRatio >= 0.6) el.play().catch(() => undefined);
        else if (autoplay || !entry.isIntersecting) el.pause();
      },
      { threshold: [0, 0.2, 0.6] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [autoplay]);

  const toggle = () => {
    const el = video.current;
    if (!el) return;
    if (el.paused) el.play().catch(() => setFailed(true));
    else el.pause();
  };

  // Tapping the video opens it full screen.
  const open = () => {
    video.current?.pause();
    onOpen();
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
          muted={sound.videoMuted}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onError={() => setFailed(true)}
          onClick={open}
          aria-label={reel.caption || `Video by ${reel.author.fullName}`}
        />
        {sound.element}
        {failed && <p className={styles.failed}>This video could not be played.</p>}
        {!playing && !failed && (
          <button type="button" className={styles.bigPlay} onClick={open} aria-label="Play full screen">
            ▶
          </button>
        )}
        <div className={styles.controls}>
          <button type="button" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>
            {playing ? '❚❚' : '▶'}
          </button>
          <span className={styles.controlsRight}>
            <button type="button" onClick={() => setMuted((m) => !m)} aria-label={muted ? 'Unmute' : 'Mute'} aria-pressed={!muted}>
              {muted ? <MuteIcon /> : <VolumeIcon />}
            </button>
            <button type="button" onClick={open} aria-label="Full screen" title="Full screen">
              <ExpandIcon />
            </button>
          </span>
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

/**
 * Full-screen reel player: opens when a reel is tapped. Fills the whole screen (and uses the
 * browser's full-screen mode where it is available). Tap to pause, arrows or swipe for the
 * next or previous reel, Esc or ✕ to close.
 */
function ReelFullscreen({
  reels,
  index,
  onIndex,
  onClose,
  onLike,
  onShare,
}: {
  reels: Reel[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  onLike: (r: Reel) => void;
  onShare: (r: Reel) => void;
}) {
  const reel = reels[index];
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [failed, setFailed] = useState(false);
  const touchY = useRef<number | null>(null);
  const sound = useReelAudio(video, reel?.audioUrl, muted);

  const go = useCallback((d: 1 | -1) => {
    const n = index + d;
    if (n >= 0 && n < reels.length) onIndex(n);
  }, [index, reels.length, onIndex]);

  // Browser full screen (not on every phone; the overlay already fills the screen).
  useEffect(() => {
    const el = box.current;
    if (el?.requestFullscreen && !document.fullscreenElement) el.requestFullscreen().catch(() => undefined);
    const onFs = () => !document.fullscreenElement && onClose();
    document.addEventListener('fullscreenchange', onFs);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    };
  }, [onClose]);

  useEffect(() => {
    setFailed(false);
    const v = video.current;
    if (!v) return;
    // Opened by a tap, so sound is allowed; fall back to muted if the browser refuses.
    v.play().catch(() => {
      setMuted(true);
      v.muted = true;
      v.play().catch(() => setFailed(true));
    });
  }, [index]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') go(-1);
      if (e.key === ' ') {
        e.preventDefault();
        const v = video.current;
        if (v) void (v.paused ? v.play() : v.pause());
      }
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [go, onClose]);

  if (!reel) return null;
  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => setFailed(true));
    else v.pause();
  };

  return (
    <div
      ref={box}
      className={styles.full}
      role="dialog"
      aria-modal="true"
      aria-label={`Reel by ${reel.author.fullName}, full screen`}
      onTouchStart={(e) => (touchY.current = e.touches[0].clientY)}
      onTouchEnd={(e) => {
        const start = touchY.current;
        touchY.current = null;
        if (start === null) return;
        const dy = e.changedTouches[0].clientY - start;
        if (Math.abs(dy) > 60) go(dy < 0 ? 1 : -1);
      }}
    >
      <video
        key={reel.id}
        ref={video}
        src={reel.videoUrl}
        className={styles.fullVideo}
        playsInline
        loop
        muted={sound.videoMuted}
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
      <button type="button" className={styles.fullClose} onClick={onClose} aria-label="Close full screen" autoFocus>
        <CloseIcon />
      </button>
      <div className={styles.fullSide}>
        <button type="button" className={`${styles.fullAction} ${reel.liked ? styles.liked : ''}`} onClick={() => onLike(reel)} aria-pressed={reel.liked} aria-label={reel.liked ? 'Unlike' : 'Like'}>
          <HeartIcon />
          <small>{compactNumber(reel.likeCount)}</small>
        </button>
        <button type="button" className={styles.fullAction} onClick={() => onShare(reel)} aria-label="Share">
          <ShareIcon />
          <small>Share</small>
        </button>
        <button type="button" className={styles.fullAction} onClick={() => setMuted((m) => !m)} aria-label={muted ? 'Unmute' : 'Mute'} aria-pressed={!muted}>
          {muted ? <MuteIcon /> : <VolumeIcon />}
          <small>{muted ? 'Sound off' : 'Sound on'}</small>
        </button>
        <button type="button" className={styles.fullAction} onClick={() => go(-1)} disabled={index === 0} aria-label="Previous reel">
          <ChevronLeftIcon className={styles.up} />
        </button>
        <button type="button" className={styles.fullAction} onClick={() => go(1)} disabled={index === reels.length - 1} aria-label="Next reel">
          <ChevronLeftIcon className={styles.down} />
        </button>
      </div>
      <div className={styles.fullMeta}>
        <span className={styles.fullAuthor}>
          <Avatar user={reel.author} size={34} />
          <b>{reel.author.fullName}</b>
          <small>{timeAgo(reel.createdAt)}</small>
        </span>
        {reel.caption && <p>{reel.caption}</p>}
        {reel.audioUrl && (
          <small className={styles.fullAudio}>
            <MusicIcon aria-hidden /> Audio added
          </small>
        )}
      </div>
    </div>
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
