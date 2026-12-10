'use client';

import { useEffect, useRef, useState } from 'react';
import type { Post, PostVisibility } from '@/lib/lotus';
import { CloseIcon, ImageIcon, VideoIcon } from '@/components/app/AppIcons';
import { useT } from '@/components/app/Preferences';
import Avatar from '@/components/app/Avatar';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import shell from '@/components/app/shell.module.css';
import styles from './posts.module.css';

const MAX_FILES = 6;
const MAX_MB = 8;
const MAX_VIDEO_MB = 50;
const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];

/** Article = text only; Image (the + menu's "Post") = text + up to 6 photos or one video; Video = text + one video. */
export type PostKind = 'article' | 'image' | 'video';
const TITLES: Record<PostKind, string> = { article: 'Write an article', image: 'Create post', video: 'Post a video' };

/** New post (article, photos or a video), or edit the text of an existing post. */
export default function CreatePostModal({
  onClose,
  onCreated,
  editPost,
  kind = 'image',
}: {
  onClose: () => void;
  onCreated: (post: Post) => void;
  editPost?: Post;
  kind?: PostKind;
}) {
  const { api, me, notify } = useSession();
  const t = useT();
  const [video, setVideo] = useState<File | null>(null);
  const [videoPreview, setVideoPreview] = useState<string | null>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const [content, setContent] = useState(editPost?.content ?? '');
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [visibility, setVisibility] = useState<PostVisibility>('public');
  const input = useRef<HTMLInputElement>(null);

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

  const pickVideo = (f: File | undefined) => {
    if (videoInput.current) videoInput.current.value = '';
    if (!f) return;
    if (!VIDEO_TYPES.includes(f.type)) return notify('Please choose an MP4, WebM or MOV video.', 'error');
    if (f.size > MAX_VIDEO_MB * 1024 * 1024) return notify(`Videos must be ${MAX_VIDEO_MB} MB or smaller.`, 'error');
    setVideo(f);
  };

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const picked = Array.from(list).filter((f) => f.type.startsWith('image/'));
    const tooBig = picked.find((f) => f.size > MAX_MB * 1024 * 1024);
    if (tooBig) notify(`${tooBig.name} is larger than ${MAX_MB} MB.`, 'error');
    const ok = picked.filter((f) => f.size <= MAX_MB * 1024 * 1024);
    setFiles((cur) => [...cur, ...ok].slice(0, MAX_FILES));
    if (input.current) input.current.value = '';
  };

  const canPost = (content.trim().length > 0 || files.length > 0 || !!video) && (kind !== 'video' || !!video || !!editPost) && !saving;

  const submit = async () => {
    if (!canPost) return;
    setSaving(true);
    try {
      if (editPost) {
        await api.updatePost(editPost.id, content);
        onCreated({ ...editPost, content: content.trim(), editedAt: new Date().toISOString() });
        notify('Post updated.');
      } else {
        const post = await api.createPost({ content, files: kind === 'image' ? files : [], video: kind === 'video' || kind === 'image' ? video : null, visibility });
        onCreated(post);
        notify('Your post is live. Hare Krishna! 🙏');
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not save the post.', 'error');
      setSaving(false);
    }
  };

  return (
    <Modal
      title={editPost ? t('Edit post') : t(TITLES[kind])}
      onClose={onClose}
      footer={
        <>
          {!editPost && kind === 'image' && (
            <button type="button" className={styles.attach} onClick={() => input.current?.click()} disabled={files.length >= MAX_FILES || !!video}>
              <ImageIcon /> {t('Photo')}
            </button>
          )}
          {/* A post holds photos or one video (the database allows one kind per post). */}
          {!editPost && kind === 'image' && (
            <button type="button" className={styles.attach} onClick={() => videoInput.current?.click()} disabled={files.length > 0}>
              <VideoIcon /> {t('Video')}
            </button>
          )}
          {!editPost && kind === 'video' && (
            <button type="button" className={styles.attach} onClick={() => videoInput.current?.click()}>
              <VideoIcon /> {video ? t('Change video') : t('Video')}
            </button>
          )}
          <button type="button" className={shell.primaryBtn} onClick={submit} disabled={!canPost}>
            {saving ? t('Saving…') : editPost ? t('Save') : t('Post')}
          </button>
        </>
      }
    >
      <div className={styles.composerHead}>
        <Avatar user={me} size={44} link={false} />
        <b>{me.fullName}</b>
        {!editPost && (
          <select
            className={styles.composerAudience}
            value={visibility}
            onChange={(e) => setVisibility(e.target.value as PostVisibility)}
            aria-label="Who can see this post"
          >
            <option value="public">{t('Public')}</option>
            <option value="friends">{t('Soulmates')}</option>
            <option value="only_me">{t('Only me')}</option>
          </select>
        )}
      </div>
      <textarea
        className={styles.composerText}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder={kind === 'article' ? t('Write your article… Hare Krishna 🙏') : t('Share your devotional thoughts… Hare Krishna 🙏')}
        maxLength={5000}
        rows={kind === 'article' ? 12 : 5}
        aria-label="Post text"
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit();
        }}
      />
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => addFiles(e.target.files)} />
      <input ref={videoInput} type="file" accept={VIDEO_TYPES.join(',')} hidden onChange={(e) => pickVideo(e.target.files?.[0])} aria-label={t('Video file')} />
      {kind === 'video' && !editPost && (
        <div className={styles.videoPick}>
          {videoPreview ? (
            <video src={videoPreview} controls muted playsInline className={styles.videoPreview} />
          ) : (
            <button type="button" className={styles.videoEmpty} onClick={() => videoInput.current?.click()}>
              <VideoIcon />
              <span>{t('Choose a video')}</span>
              <small>MP4, WebM or MOV · {MAX_VIDEO_MB} MB</small>
            </button>
          )}
        </div>
      )}
      {kind === 'image' && !editPost && videoPreview && (
        <div className={styles.videoPick}>
          <video src={videoPreview} controls muted playsInline className={styles.videoPreview} />
          <button type="button" className={styles.videoRemove} onClick={() => setVideo(null)} aria-label={t('Remove video')}>
            <CloseIcon />
          </button>
        </div>
      )}
      {previews.length > 0 && (
        <div className={styles.previews}>
          {previews.map((src, i) => (
            <div key={src} className={styles.preview}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" />
              <button type="button" onClick={() => setFiles((f) => f.filter((_, j) => j !== i))} aria-label="Remove photo">
                <CloseIcon />
              </button>
            </div>
          ))}
        </div>
      )}
      {!editPost && kind === 'image' && <p className={styles.hint}>Up to {MAX_FILES} photos ({MAX_MB} MB each) or one video (MP4, WebM or MOV, {MAX_VIDEO_MB} MB). Use #hashtags to help others find your post.</p>}
    </Modal>
  );
}
