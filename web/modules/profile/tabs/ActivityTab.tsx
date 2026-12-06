'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { timeAgo, type ActivityItem, type Profile } from '@/lib/lotus';
import { TrashIcon } from '@/components/app/AppIcons';
import Modal from '@/components/app/Modal';
import { useT } from '@/components/app/Preferences';
import { useSession } from '@/components/app/SessionProvider';
import shell from '@/components/app/shell.module.css';
import styles from '../profile.module.css';

const ICON: Record<ActivityItem['kind'], string> = { post: '📝', comment: '💬', reaction: '🙏', friend: '🤝', community: '🪷' };

/**
 * Activity tab: the member's recent posts, comments, reactions and more.
 * On your own profile each item has a remove button (with a confirmation). Removing hides the
 * item from your Activity only; the post, comment or reaction itself is not deleted.
 * Other members' activity can never be removed (the database only accepts your own).
 */
export default function ActivityTab({ profile, isMe }: { profile: Profile; isMe: boolean }) {
  const { api, postsVersion, notify } = useSession();
  const t = useT();
  const [items, setItems] = useState<ActivityItem[] | null>(null);
  const [confirm, setConfirm] = useState<ActivityItem | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.listActivity(profile.id).then(setItems).catch(() => setItems([]));
  }, [api, profile.id, postsVersion]);

  const remove = async () => {
    if (!confirm) return;
    setBusy(true);
    try {
      await api.removeActivity(confirm.id);
      setItems((cur) => cur?.filter((x) => x.id !== confirm.id) ?? cur);
      notify(t('Removed from your activity.'));
      setConfirm(null);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not remove this activity.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={styles.panel} aria-label="Activity">
      <h2 className={styles.panelTitle}>Recent activity</h2>
      {!items && <p className={styles.emptySmall}>Loading…</p>}
      {items?.length === 0 && <p className={styles.emptySmall}>No activity yet.</p>}
      <ol className={styles.timeline}>
        {items?.map((a) => (
          <li key={a.id}>
            <span aria-hidden>{ICON[a.kind]}</span>
            <div className={styles.timelineMain}>
              {a.postId ? <Link href={`/feed?post=${a.postId}`}>{a.text}</Link> : <b>{a.text}</b>}
              <small>{timeAgo(a.createdAt)}</small>
            </div>
            {isMe && (
              <button type="button" className={styles.timelineRemove} onClick={() => setConfirm(a)} aria-label={`${t('Remove from activity')}: ${a.text}`} title={t('Remove from activity')}>
                <TrashIcon />
              </button>
            )}
          </li>
        ))}
      </ol>

      {confirm && (
        <Modal
          title={t('Remove activity?')}
          onClose={() => !busy && setConfirm(null)}
          footer={
            <>
              <button type="button" className={shell.ghostBtn} onClick={() => setConfirm(null)} disabled={busy}>
                {t('Cancel')}
              </button>
              <button type="button" className={shell.primaryBtn} onClick={remove} disabled={busy}>
                {busy ? t('Removing…') : t('Remove')}
              </button>
            </>
          }
        >
          <p className={shell.confirmText}>
            {t('Remove this item from your activity?')} “{confirm.text}”
          </p>
        </Modal>
      )}
    </section>
  );
}
