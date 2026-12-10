'use client';

import { useEffect, useState } from 'react';
import type { CreatorAccess, Post } from '@/lib/lotus';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import shell from '@/components/app/shell.module.css';
import CreatePostModal, { type PostKind } from '@/components/posts/CreatePostModal';
import { ArticleIcon, ImageIcon, ReelsIcon, VideoIcon } from '@/components/app/AppIcons';
import { useT } from '@/components/app/Preferences';
import { AddStoryModal } from '@/modules/feed/Stories';
import { UploadReelModal } from '@/modules/reels/ReelsView';
import CreatorApplicationModal from './CreatorApplicationModal';
import styles from './creator.module.css';

type Choice = PostKind | 'story' | 'reel';
export type CreateChoice = Choice;

/**
 * What the + button opens: the one place to create content.
 * Members who are not approved yet get the Content Creator application (or the status of the one they sent).
 * Approved creators (and admins) choose what to create: a post (article, image or video), a story or a reel.
 * The status is re-read from the database each time, so a fresh approval works at once.
 */
export default function CreateGate({
  initial,
  onClose,
  onCreated,
  onDone,
}: {
  /** Already picked (the + menu in the header): skip the chooser and open this once access is confirmed. */
  initial?: Choice;
  onClose: () => void;
  onCreated: (post: Post) => void;
  /** After a story or reel was published. */
  onDone?: (what: 'story' | 'reel') => void;
}) {
  const { refreshCreator, notify } = useSession();
  const t = useT();
  const [choice, setChoice] = useState<Choice | null>(initial ?? null);
  const [access, setAccess] = useState<CreatorAccess | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setError(null);
    refreshCreator()
      .then((a) => alive && setAccess(a))
      .catch((e) => alive && setError(e instanceof Error ? e.message : 'Could not check your creator status.'));
    return () => {
      alive = false;
    };
  }, [refreshCreator, attempt]);

  if (access?.canPublish) {
    if (choice === 'story')
      return (
        <AddStoryModal
          onClose={onClose}
          onAdded={() => {
            notify(t('Your story is live for 24 hours.'));
            (onDone ?? onClose)('story');
          }}
        />
      );
    if (choice === 'reel') return <UploadReelModal onClose={onClose} onDone={() => (onDone ?? onClose)('reel')} />;
    if (choice) return <CreatePostModal kind={choice} onClose={onClose} onCreated={onCreated} />;
    return <CreateChooser onClose={onClose} onPick={setChoice} />;
  }

  if (access)
    return (
      <CreatorApplicationModal
        application={access.application}
        onClose={onClose}
        onSubmitted={() => refreshCreator().catch(() => undefined)}
      />
    );

  return (
    <Modal
      title="Create"
      onClose={onClose}
      footer={
        error ? (
          <button type="button" className={shell.primaryBtn} onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        ) : undefined
      }
    >
      {error ? (
        <p className={styles.formError} role="alert">
          {error}
        </p>
      ) : (
        <div className={styles.loading} aria-busy="true" aria-label="Checking your creator status">
          <span className={shell.spinner} />
        </div>
      )}
    </Modal>
  );
}

const OPTIONS: { id: Choice; label: string; text: string; Icon: typeof ArticleIcon; group: 'post' | 'other' }[] = [
  { id: 'article', label: 'Article', text: 'Write a text post', Icon: ArticleIcon, group: 'post' },
  { id: 'image', label: 'Image', text: 'Share up to 6 photos', Icon: ImageIcon, group: 'post' },
  { id: 'video', label: 'Video', text: 'Share one video', Icon: VideoIcon, group: 'post' },
  { id: 'story', label: 'Story', text: 'A photo for 24 hours', Icon: ImageIcon, group: 'other' },
  { id: 'reel', label: 'Reel', text: 'A short vertical video', Icon: ReelsIcon, group: 'other' },
];

/** Approved creators pick what to create. */
function CreateChooser({ onClose, onPick }: { onClose: () => void; onPick: (c: Choice) => void }) {
  const t = useT();
  const option = (o: (typeof OPTIONS)[number]) => (
    <button key={o.id} type="button" className={styles.choice} onClick={() => onPick(o.id)}>
      <span className={styles.choiceIcon} aria-hidden>
        <o.Icon />
      </span>
      <b>{t(o.label)}</b>
      <small>{t(o.text)}</small>
    </button>
  );
  return (
    <Modal title={t('Create')} onClose={onClose}>
      <p className={styles.choiceGroup}>{t('Post')}</p>
      <div className={styles.choices}>{OPTIONS.filter((o) => o.group === 'post').map(option)}</div>
      <p className={styles.choiceGroup}>{t('Stories & Reels')}</p>
      <div className={styles.choices}>{OPTIONS.filter((o) => o.group === 'other').map(option)}</div>
    </Modal>
  );
}
