'use client';

import { useEffect, useRef, useState } from 'react';
import { createCommunityPost } from '@/lib/lotus/communityApi';
import { CloseIcon, ImageIcon, SendIcon, VideoIcon } from '@/components/app/AppIcons';
import Avatar from '@/components/app/Avatar';
import { useSession } from '@/components/app/SessionProvider';
import ui from '@/components/ui/ui.module.css';
import posts from '@/components/posts/posts.module.css';
import styles from './communities.module.css';

const MAX_FILES = 6;
const MAX_MB = 8;
const MAX_VIDEO_MB = 50;
const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];

/** New post in one community: text, up to 6 photos, or one video. */
export default function CommunityComposer({
  communityId,
  communityName,
  upgraded,
  onPosted,
}: {
  communityId: string;
  communityName: string;
  upgraded: boolean;
  onPosted: (id: string) => void;
}) {
  const { api, me, notify } = useSession();
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [video, setVideo] = useState<File | null>(null);
  const [videoPreview, setVideoPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const urls = files.map((f) => URL.createObjectURL(f));
    setPreviews(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);
  useEffect(() => {
    if (!video) return setVideoPreview(null);
    const url = URL.createObjectURL(video);
    setVideoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [video]);

  const addPhotos = (list: FileList | null) => {
    if (photoInput.current) photoInput.current.value = '';
    if (!list) return;
    const picked = Array.from(list).filter((f) => f.type.startsWith('image/'));
    const ok = picked.filter((f) => f.size <= MAX_MB * 1024 * 1024);
    if (ok.length < picked.length) notify(`Photos must be ${MAX_MB} MB or smaller.`, 'error');
    setVideo(null);
    setFiles((cur) => [...cur, ...ok].slice(0, MAX_FILES));
  };
  const pickVideo = (f: File | undefined) => {
    if (videoInput.current) videoInput.current.value = '';
    if (!f) return;
    if (!VIDEO_TYPES.includes(f.type)) return notify('Please choose an MP4, WebM or MOV video.', 'error');
    if (f.size > MAX_VIDEO_MB * 1024 * 1024) return notify(`Videos must be ${MAX_VIDEO_MB} MB or smaller.`, 'error');
    setFiles([]);
    setVideo(f);
  };

  const canPost = (text.trim().length > 0 || files.length > 0 || !!video) && !saving;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canPost) return;
    setSaving(true);
    try {
      const imageUrls = await Promise.all(files.map((f) => api.uploadImage('post-images', f)));
      const videoUrl = video ? await api.uploadImage('reels', video) : '';
      const id = await createCommunityPost(communityId, { content: text, imageUrls, videoUrl }, upgraded);
      setText('');
      setFiles([]);
      setVideo(null);
      notify('Posted. Hare Krishna! 🙏');
      onPosted(id);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not post.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className={`${ui.card} ${styles.composerCard}`} onSubmit={submit}>
      <div className={styles.composer}>
        <Avatar user={me} size={44} link={false} />
        <textarea
          className={ui.textarea}
          placeholder={`Share something with ${communityName}…`}
          value={text}
          maxLength={5000}
          onChange={(e) => setText(e.target.value)}
          aria-label="New community post"
        />
      </div>
      {previews.length > 0 && (
        <div className={posts.previews}>
          {previews.map((src, i) => (
            <div key={src} className={posts.preview}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" />
              <button type="button" onClick={() => setFiles((f) => f.filter((_, j) => j !== i))} aria-label="Remove photo">
                <CloseIcon />
              </button>
            </div>
          ))}
        </div>
      )}
      {videoPreview && (
        <div className={posts.videoPick}>
          <video src={videoPreview} controls muted playsInline className={posts.videoPreview} />
          <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => setVideo(null)}>
            <CloseIcon /> Remove video
          </button>
        </div>
      )}
      <div className={ui.spread}>
        <div className={ui.row}>
          {upgraded && (
            <>
              <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => photoInput.current?.click()} disabled={files.length >= MAX_FILES}>
                <ImageIcon /> Photo
              </button>
              <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => videoInput.current?.click()}>
                <VideoIcon /> Video
              </button>
            </>
          )}
          <span className={ui.hint}>{text.length}/5000</span>
        </div>
        <button type="submit" className={ui.btn} disabled={!canPost}>
          <SendIcon /> {saving ? 'Posting…' : 'Post'}
        </button>
      </div>
      <input ref={photoInput} type="file" accept="image/*" multiple hidden onChange={(e) => addPhotos(e.target.files)} aria-label="Photos" />
      <input ref={videoInput} type="file" accept={VIDEO_TYPES.join(',')} hidden onChange={(e) => pickVideo(e.target.files?.[0])} aria-label="Video file" />
    </form>
  );
}
