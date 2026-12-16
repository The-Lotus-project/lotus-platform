'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { timeAgo, type ReactionType, type Reel } from '@/lib/lotus';
import { FlagIcon, MusicIcon, ReelsIcon, ShareIcon, TrashIcon } from '@/components/app/AppIcons';
import AudioPicker, { type PickedAudio } from '@/components/media/AudioPicker';
import ReelEditor, { type ReelEditorResult } from '@/components/media/ReelEditor';
import ReportModal from '@/components/moderation/ReportModal';
import Avatar from '@/components/app/Avatar';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import { EmptyState, ErrorState, Loading, Notice, PageHeader } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import { useReelsAutoplay } from '@/lib/reelPrefs';
import { PHOTO_REEL_SECONDS, REEL_MAX_SECONDS, VOLUME_MAX, audioSeconds, needsRender, renderReel, type ReelSource } from '@/lib/reelRender';
import { ReelReactButton, useReelActions } from './reelParts';
import { allowSound, isSoundAllowed, playWithSound, useReelAudio, useSoundOn } from './reelSound';
import ReelViewer from './ReelViewer';
import styles from './reels.module.css';

/**
 * Reel limits (15 Dec): portrait 9:16, up to 60 seconds, and a saved file of at most 50 MB (the largest
 * single file on the Supabase Free plan). The chosen photo or video is cropped in the browser first,
 * so the original may be larger than the saved reel.
 */
const MAX_MB = 50;
const MAX_SOURCE_MB = 500;
const MAX_PHOTO_MB = 20;
const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * Short devotional videos. Approved Content Creators can publish; everyone can watch, react, comment and share.
 * 15 Dec: reels are portrait 9:16, shown at their own size with sound always on.
 * 16 Dec: double-tap a reel for the full-screen view (ReelViewer), where only that reel plays.
 */
export default function ReelsView() {
  const { api, me, postsVersion } = useSession();
  const params = useSearchParams();
  const focus = params.get('r');
  const reels = useLoad(() => api.listReels(), [api, postsVersion]);
  const [autoplay] = useReelsAutoplay();
  const [viewing, setViewing] = useState<number | null>(null);
  const actions = useReelActions(reels.setData);

  const ordered = (() => {
    const list = reels.data ?? [];
    const f = list.find((r) => r.id === focus);
    return f ? [f, ...list.filter((r) => r.id !== focus)] : list;
  })();

  return (
    <div className={ui.page}>
      <PageHeader bare hideTitle title="Reels" />
      {reels.loading && <div className={ui.card}><Loading label="Loading reels" /></div>}
      {reels.error && <div className={ui.card}><ErrorState message={reels.error} onRetry={reels.reload} /></div>}
      {!reels.loading && !reels.error && ordered.length === 0 && (
        <div className={ui.card}>
          <EmptyState icon={<ReelsIcon />} title="No reels yet" text="Approved Content Creators can share the first short video from the + button at the top." />
        </div>
      )}
      <div className={styles.feed}>
        {ordered.map((r, i) => (
          <ReelCard
            key={r.id}
            reel={r}
            autoplay={autoplay}
            stopped={viewing !== null}
            mine={r.author.id === me.id}
            onReact={(t) => actions.react(r, t)}
            onShare={() => actions.share(r)}
            onDelete={() => actions.remove(r)}
            onOpen={() => setViewing(i)}
          />
        ))}
      </div>
      {viewing !== null && <ReelViewer reels={ordered} start={Math.min(viewing, ordered.length - 1)} setList={reels.setData} onClose={() => setViewing(null)} />}
    </div>
  );
}

function ReelCard({
  reel,
  autoplay,
  stopped,
  mine,
  onReact,
  onShare,
  onDelete,
  onOpen,
}: {
  reel: Reel;
  autoplay: boolean;
  /** The full-screen view is open: this reel stays stopped. */
  stopped: boolean;
  mine: boolean;
  onReact: (t: ReactionType | null) => void;
  onShare: () => void;
  onDelete: () => void;
  onOpen: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [reporting, setReporting] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const soundOn = useSoundOn();
  const hasOwnAudio = Boolean(reel.audioUrl) && !reel.audioMixed;
  const sound = useReelAudio(video, hasOwnAudio ? reel.audioUrl : undefined, !soundOn);

  // Once the member has tapped anywhere, a reel that started silently gets its sound.
  useEffect(() => {
    const el = video.current;
    if (el && soundOn && !hasOwnAudio) el.muted = false;
  }, [soundOn, hasOwnAudio]);

  // Pause when scrolled out of view or while the full-screen view is open. With auto-play on
  // (Settings > Reels settings), the reel that is mostly on screen plays by itself.
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (!autoplay || stopped) el.pause();
    if (stopped) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (autoplay && entry.intersectionRatio >= 0.6) playWithSound(el, isSoundAllowed(), hasOwnAudio).catch(() => undefined);
        else if (autoplay || !entry.isIntersecting) el.pause();
      },
      { threshold: [0, 0.2, 0.6] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [autoplay, hasOwnAudio, stopped]);

  // One tap on the video: play or pause. Two quick taps (or a double-click): full screen.
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onVideoTap = () => {
    allowSound();
    if (tapTimer.current) {
      clearTimeout(tapTimer.current);
      tapTimer.current = null;
      video.current?.pause();
      return onOpen();
    }
    tapTimer.current = setTimeout(() => {
      tapTimer.current = null;
      toggle();
    }, 260);
  };
  useEffect(() => () => {
    if (tapTimer.current) clearTimeout(tapTimer.current);
  }, []);

  // Tap the play button to play or pause. A tap also allows sound.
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
          onClick={onVideoTap}
          title="Tap to play or pause · double-tap for full screen"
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
        <ReelReactButton reel={reel} onReact={onReact} />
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
  const [source, setSource] = useState<ReelSource | null>(null);
  const [edit, setEdit] = useState<ReelEditorResult | null>(null);
  const [caption, setCaption] = useState('');
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [audio, setAudio] = useState<PickedAudio | null>(null);
  const [audioLength, setAudioLength] = useState(0);
  const [audioBusy, setAudioBusy] = useState(false);
  const [videoVolume, setVideoVolume] = useState(1);
  const [audioVolume, setAudioVolume] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  // A photo reel lasts as long as its audio (up to 60 s), or 15 s without audio.
  useEffect(() => {
    if (!audio) return setAudioLength(0);
    let live = true;
    audioSeconds(audio.url).then((n) => live && setAudioLength(n));
    return () => {
      live = false;
    };
  }, [audio]);
  const photoSeconds = audio && audioLength > 0 ? Math.min(REEL_MAX_SECONDS, audioLength) : PHOTO_REEL_SECONDS;

  const pick = (f: File | undefined) => {
    if (!f) return;
    const isImage = IMAGE_TYPES.includes(f.type);
    if (!isImage && !VIDEO_TYPES.includes(f.type)) return setError('Please choose a photo (JPG, PNG or WebP) or a video (MP4, WebM or MOV).');
    if (f.size > (isImage ? MAX_PHOTO_MB : MAX_SOURCE_MB) * 1024 * 1024)
      return setError(isImage ? `Photos must be ${MAX_PHOTO_MB} MB or smaller.` : `Videos must be ${MAX_SOURCE_MB} MB or smaller.`);
    setError(null);
    setEdit(null);
    setSource({ kind: isImage ? 'image' : 'video', file: f });
  };

  const save = async () => {
    if (!source || !edit) return setError('Choose a photo or video first.');
    setSaving(true);
    setError(null);
    try {
      const plan = source.kind === 'image' ? { ...edit.plan, duration: photoSeconds } : edit.plan;
      // 16 Dec: the video's own sound and the added audio are mixed into the reel at their volumes.
      const sound = { videoVolume: source.kind === 'video' ? videoVolume : 0, audio: audio ? { url: audio.url, volume: audioVolume } : null };
      let file = source.file;
      const render = needsRender(source, plan, edit.natural, edit.fileSeconds, sound);
      if (render) {
        setProgress(0);
        file = await renderReel(source, plan, setProgress, sound);
      }
      if (file.size > MAX_MB * 1024 * 1024) throw new Error(`The reel is larger than ${MAX_MB} MB. Please choose a shorter part, or a smaller video.`);
      setProgress(null);
      await api.createReel(file, caption, audio?.url ?? '', render && !!audio);
      notify('Your reel is live. Hare Krishna! 🙏');
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed.');
    } finally {
      setSaving(false);
      setProgress(null);
    }
  };

  return (
    <Modal
      title="Create reel"
      onClose={onClose}
      footer={
        <>
          <button type="button" className={ui.btnGhost} onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className={ui.btn} onClick={save} disabled={saving || !source || !edit || audioBusy}>
            {progress !== null ? `Preparing… ${Math.round(progress * 100)}%` : saving ? 'Uploading…' : 'Publish reel'}
          </button>
        </>
      }
    >
      <div className={ui.stack}>
        {source ? (
          <ReelEditor source={source} photoSeconds={photoSeconds} hasAudio={Boolean(audio)} onChange={setEdit} onError={(m) => (setError(m), setSource(null))} />
        ) : (
          <button type="button" className={styles.pick} onClick={() => input.current?.click()}>
            <ReelsIcon />
            <span>Choose a photo or video</span>
            <small>Reels are portrait (9:16) and up to {REEL_MAX_SECONDS} seconds. You can crop it in the next step.</small>
            <small>
              Videos: MP4, WebM or MOV · Photos: JPG, PNG or WebP
            </small>
          </button>
        )}
        {source && (
          <button type="button" className={ui.btnGhost} onClick={() => input.current?.click()} disabled={saving}>
            Choose another photo or video
          </button>
        )}
        <input
          ref={input}
          type="file"
          accept={[...VIDEO_TYPES, ...IMAGE_TYPES].join(',')}
          hidden
          onChange={(e) => (pick(e.target.files?.[0]), (e.target.value = ''))}
          aria-label="Photo or video file"
        />
        <label className={ui.field}>
          <span className={ui.label}>Caption</span>
          <textarea className={ui.textarea} value={caption} maxLength={300} onChange={(e) => setCaption(e.target.value)} placeholder="Add a caption and #hashtags" />
          <span className={ui.hint}>{caption.length}/300</span>
        </label>
        <AudioPicker value={audio} onChange={setAudio} onBusy={setAudioBusy} />
        {source?.kind === 'video' && <VolumeSlider label="Video sound" value={videoVolume} onChange={setVideoVolume} />}
        {audio && <VolumeSlider label="Added audio" value={audioVolume} onChange={setAudioVolume} />}
        {(source?.kind === 'video' || audio) && <span className={ui.hint}>Both sounds are mixed into the reel at these volumes. 100% is the original loudness.</span>}
        {progress !== null && <span className={ui.hint}>Preparing your reel in this browser. Please keep this window open.</span>}
        {error && <Notice tone="error">{error}</Notice>}
      </div>
    </Modal>
  );
}

/** Volume for the video's own sound or the added audio: 0% (silent) to 200% (twice as loud). */
function VolumeSlider({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className={styles.volume}>
      <span>
        {label} <b>{Math.round(value * 100)}%</b>
      </span>
      <input type="range" min={0} max={VOLUME_MAX} step={0.05} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={`${label} volume`} />
    </label>
  );
}
