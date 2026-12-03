'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { compactNumber, timeAgo, type Reel } from '@/lib/lotus';
import { FlagIcon, HeartIcon, MuteIcon, PlusIcon, ReelsIcon, ShareIcon, TrashIcon, VolumeIcon } from '@/components/app/AppIcons';
import ReportModal from '@/components/moderation/ReportModal';
import Avatar from '@/components/app/Avatar';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import CreateGate from '@/components/creator/CreateGate';
import { EmptyState, ErrorState, Loading, Notice, PageHeader } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import styles from './reels.module.css';

const MAX_MB = 50;
const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];

/** Short devotional videos. Approved Content Creators can publish; everyone can watch, like and share. */
export default function ReelsView() {
  const { api, me, notify, creator, refreshCreator } = useSession();
  const params = useSearchParams();
  const focus = params.get('r');
  const reels = useLoad(() => api.listReels(), [api]);
  const [uploading, setUploading] = useState(false);
  const [applying, setApplying] = useState(false);

  const ordered = (() => {
    const list = reels.data ?? [];
    const f = list.find((r) => r.id === focus);
    return f ? [f, ...list.filter((r) => r.id !== focus)] : list;
  })();

  const create = async () => {
    const access = creator ?? (await refreshCreator().catch(() => null));
    if (access?.canPublish) setUploading(true);
    else setApplying(true);
  };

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
        eyebrow="Learn"
        title="Reels"
        subtitle="Short kirtans, classes and moments of seva from the community."
        actions={
          <button type="button" className={ui.btn} onClick={create}>
            <PlusIcon /> Create reel
          </button>
        }
      />
      {reels.loading && <div className={ui.card}><Loading label="Loading reels" /></div>}
      {reels.error && <div className={ui.card}><ErrorState message={reels.error} onRetry={reels.reload} /></div>}
      {!reels.loading && !reels.error && ordered.length === 0 && (
        <div className={ui.card}>
          <EmptyState icon={<ReelsIcon />} title="No reels yet" text="Approved Content Creators can share the first short video." action={{ label: 'Create reel', onClick: create }} />
        </div>
      )}
      <div className={styles.feed}>
        {ordered.map((r) => (
          <ReelCard key={r.id} reel={r} mine={r.author.id === me.id} onLike={() => like(r)} onShare={() => share(r)} onDelete={() => remove(r)} />
        ))}
      </div>

      {uploading && <UploadReelModal onClose={() => setUploading(false)} onDone={() => (setUploading(false), reels.reload())} />}
      {applying && <CreateGate onClose={() => setApplying(false)} onCreated={() => setApplying(false)} />}
    </div>
  );
}

function ReelCard({ reel, mine, onLike, onShare, onDelete }: { reel: Reel; mine: boolean; onLike: () => void; onShare: () => void; onDelete: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [reporting, setReporting] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [failed, setFailed] = useState(false);

  // Pause when scrolled out of view.
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => !entry.isIntersecting && el.pause(), { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const toggle = () => {
    const el = video.current;
    if (!el) return;
    if (el.paused) el.play().catch(() => setFailed(true));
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
          muted={muted}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onError={() => setFailed(true)}
          onClick={toggle}
          aria-label={reel.caption || `Video by ${reel.author.fullName}`}
        />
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
          <button type="button" onClick={() => setMuted((m) => !m)} aria-label={muted ? 'Unmute' : 'Mute'} aria-pressed={!muted}>
            {muted ? <MuteIcon /> : <VolumeIcon />}
          </button>
        </div>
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

function UploadReelModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { api, notify } = useSession();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const pick = (f: File | undefined) => {
    if (!f) return;
    if (!VIDEO_TYPES.includes(f.type)) return setError('Please choose an MP4, WebM or MOV video.');
    if (f.size > MAX_MB * 1024 * 1024) return setError(`Videos must be ${MAX_MB} MB or smaller.`);
    setError(null);
    setFile(f);
  };

  const save = async () => {
    if (!file) return setError('Choose a video first.');
    setSaving(true);
    setError(null);
    try {
      await api.createReel(file, caption);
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
          <button type="button" className={ui.btn} onClick={save} disabled={saving || !file}>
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
            <small>MP4, WebM or MOV · up to {MAX_MB} MB</small>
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
        {error && <Notice tone="error">{error}</Notice>}
      </div>
    </Modal>
  );
}
