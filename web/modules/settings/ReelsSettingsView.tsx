'use client';

import { ReelsIcon } from '@/components/app/AppIcons';
import { useT } from '@/components/app/Preferences';
import { PageHeader } from '@/components/ui/States';
import ui from '@/components/ui/ui.module.css';
import { useReelsAutoplay } from '@/lib/reelPrefs';
import styles from './settings.module.css';

/** Reels settings: auto-play on or off (saved on this device). */
export default function ReelsSettingsView() {
  const t = useT();
  const [autoplay, setAutoplay] = useReelsAutoplay();
  return (
    <div className={ui.page}>
      <PageHeader bare title="Reels settings" />
      <nav className={`${ui.card} ${styles.menu}`} aria-label={t('Reels settings')}>
        <div className={styles.menuRow}>
          <span className={styles.icon} aria-hidden>
            <ReelsIcon />
          </span>
          <span className={styles.menuText}>
            <b id="reels-autoplay-label">{t('Auto-play')}</b>
            <small>{t('Start playing reels as soon as you open Reels (sound off until you tap it)')}</small>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={autoplay}
            aria-labelledby="reels-autoplay-label"
            className={`${styles.switch} ${autoplay ? styles.switchOn : ''}`}
            onClick={() => setAutoplay(!autoplay)}
          >
            <span />
          </button>
        </div>
      </nav>
    </div>
  );
}
