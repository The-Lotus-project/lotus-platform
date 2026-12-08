'use client';

import { createPortal } from 'react-dom';
import Modal from './Modal';
import { useT } from './Preferences';
import styles from './shell.module.css';

/** "Log Out?" confirmation shown before any Log Out option signs the member out. */
export default function LogoutConfirm({ busy = false, onCancel, onConfirm }: { busy?: boolean; onCancel: () => void; onConfirm: () => void }) {
  const t = useT();
  const dialog = (
    <Modal
      title={t('Log Out?')}
      onClose={() => !busy && onCancel()}
      footer={
        <>
          <button type="button" className={styles.ghostBtn} onClick={onCancel} disabled={busy}>
            {t('Cancel')}
          </button>
          <button type="button" className={styles.primaryBtn} onClick={onConfirm} disabled={busy}>
            {busy ? t('Logging out…') : t('Log Out')}
          </button>
        </>
      }
    >
      <p className={styles.confirmText}>{t('Are you sure you want to log out of your LOTUS account?')}</p>
    </Modal>
  );
  // Rendered at the top of the app, so a drawer or sidebar never clips or offsets it.
  if (typeof document === 'undefined') return dialog;
  return createPortal(dialog, document.querySelector('[data-lotus-app], [data-lotus-admin]') ?? document.body);
}
