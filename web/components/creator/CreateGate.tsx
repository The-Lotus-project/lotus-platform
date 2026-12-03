'use client';

import { useEffect, useState } from 'react';
import type { CreatorAccess, Post } from '@/lib/lotus';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import shell from '@/components/app/shell.module.css';
import CreatePostModal from '@/components/posts/CreatePostModal';
import CreatorApplicationModal from './CreatorApplicationModal';
import styles from './creator.module.css';

/**
 * What the + button opens. Approved creators (and admins) get the normal post composer;
 * everyone else gets the Content Creator application, or the status of the one they sent.
 * The status is re-read from the database each time, so a fresh approval works at once.
 */
export default function CreateGate({ onClose, onCreated }: { onClose: () => void; onCreated: (post: Post) => void }) {
  const { refreshCreator } = useSession();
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

  if (access?.canPublish) return <CreatePostModal onClose={onClose} onCreated={onCreated} />;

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
