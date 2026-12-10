'use client';

import { useEffect, useState } from 'react';
import type { CreatorAccess, Post } from '@/lib/lotus';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import shell from '@/components/app/shell.module.css';
import CreatePostModal, { type PostKind } from '@/components/posts/CreatePostModal';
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
 * Approved creators (and admins) go straight to what they picked in the create menu: a story, a reel or a post.
 * The status is re-read from the database each time, so a fresh approval works at once.
 */
export default function CreateGate({
  initial,
  onClose,
  onCreated,
  onDone,
}: {
  /** What was picked in the create menu (CreateMenu); opened once creator access is confirmed. */
  initial: Choice;
  onClose: () => void;
  onCreated: (post: Post) => void;
  /** After a story or reel was published. */
  onDone?: (what: 'story' | 'reel') => void;
}) {
  const { refreshCreator, notify } = useSession();
  const t = useT();
  const choice = initial;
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
    return <CreatePostModal kind={choice} onClose={onClose} onCreated={onCreated} />;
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
