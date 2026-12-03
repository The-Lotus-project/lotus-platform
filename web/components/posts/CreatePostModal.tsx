'use client';

import { useEffect, useRef, useState } from 'react';
import type { Post, PostVisibility } from '@/lib/lotus';
import { CloseIcon, ImageIcon } from '@/components/app/AppIcons';
import Avatar from '@/components/app/Avatar';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import shell from '@/components/app/shell.module.css';
import styles from './posts.module.css';

const MAX_FILES = 6;
const MAX_MB = 8;

/** New post (text + up to 6 photos), or edit the text of an existing post. */
export default function CreatePostModal({
  onClose,
  onCreated,
  editPost,
}: {
  onClose: () => void;
  onCreated: (post: Post) => void;
  editPost?: Post;
}) {
  const { api, me, notify } = useSession();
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

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const picked = Array.from(list).filter((f) => f.type.startsWith('image/'));
    const tooBig = picked.find((f) => f.size > MAX_MB * 1024 * 1024);
    if (tooBig) notify(`${tooBig.name} is larger than ${MAX_MB} MB.`, 'error');
    const ok = picked.filter((f) => f.size <= MAX_MB * 1024 * 1024);
    setFiles((cur) => [...cur, ...ok].slice(0, MAX_FILES));
    if (input.current) input.current.value = '';
  };

  const canPost = (content.trim().length > 0 || files.length > 0) && !saving;

  const submit = async () => {
    if (!canPost) return;
    setSaving(true);
    try {
      if (editPost) {
        await api.updatePost(editPost.id, content);
        onCreated({ ...editPost, content: content.trim(), editedAt: new Date().toISOString() });
        notify('Post updated.');
      } else {
        const post = await api.createPost({ content, files, visibility });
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
      title={editPost ? 'Edit post' : 'Create post'}
      onClose={onClose}
      footer={
        <>
          {!editPost && (
            <button type="button" className={styles.attach} onClick={() => input.current?.click()} disabled={files.length >= MAX_FILES}>
              <ImageIcon /> Photo
            </button>
          )}
          <button type="button" className={shell.primaryBtn} onClick={submit} disabled={!canPost}>
            {saving ? 'Saving…' : editPost ? 'Save' : 'Post'}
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
            <option value="public">Public</option>
            <option value="friends">Friends</option>
            <option value="only_me">Only me</option>
          </select>
        )}
      </div>
      <textarea
        className={styles.composerText}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder="Share your devotional thoughts… Hare Krishna 🙏"
        maxLength={5000}
        rows={5}
        aria-label="Post text"
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit();
        }}
      />
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => addFiles(e.target.files)} />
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
      {!editPost && <p className={styles.hint}>Up to {MAX_FILES} photos, {MAX_MB} MB each. Use #hashtags to help others find your post.</p>}
    </Modal>
  );
}
