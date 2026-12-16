'use client';

import { useState } from 'react';
import { BookmarkIcon, ReelsIcon } from '@/components/app/AppIcons';
import { useSession } from '@/components/app/SessionProvider';
import { useT } from '@/components/app/Preferences';
import { EmptyState, ErrorState, Loading, PageHeader } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import { useReelsAutoplay } from '@/lib/reelPrefs';
import ReelViewer from '@/modules/reels/ReelViewer';
import reelStyles from '@/modules/reels/reels.module.css';
import styles from './settings.module.css';

/** Reels settings: auto-play on or off (saved on this device), and the member's Saved reels (16 Dec). */
export default function ReelsSettingsView() {
  const t = useT();
  const { api } = useSession();
  const [autoplay, setAutoplay] = useReelsAutoplay();
  const saved = useLoad(() => api.listReels({ savedOnly: true }), [api]);
  const [viewing, setViewing] = useState<number | null>(null);
  // Unsaved in the full-screen view: it leaves this list when the view closes.
  const closeViewer = () => {
    setViewing(null);
    saved.setData((cur) => cur?.filter((r) => r.saved) ?? cur);
  };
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

      <section className={ui.card} aria-labelledby="saved-reels-title" id="saved">
        <h2 id="saved-reels-title" className={`${ui.h2} ${reelStyles.savedTitle}`}>
          <BookmarkIcon aria-hidden /> {t('Saved reels')}
        </h2>
        {saved.loading && <Loading label={t('Loading saved reels')} />}
        {saved.error && <ErrorState message={saved.error} onRetry={saved.reload} />}
        {!saved.loading && !saved.error && (saved.data?.length ?? 0) === 0 && (
          <EmptyState icon={<BookmarkIcon />} title={t('No saved reels yet')} text={t('Open a reel full screen and choose Save from the ⋯ menu.')} />
        )}
        {!!saved.data?.length && (
          <div className={reelStyles.savedGrid}>
            {saved.data.map((r, i) => (
              <button key={r.id} type="button" className={reelStyles.savedTile} onClick={() => setViewing(i)} aria-label={`${t('Play reel by')} ${r.author.fullName}`}>
                <video src={`${r.videoUrl}#t=0.1`} preload="metadata" muted playsInline />
                <span>{r.author.fullName}</span>
              </button>
            ))}
          </div>
        )}
      </section>
      {viewing !== null && saved.data && saved.data.length > 0 && (
        <ReelViewer reels={saved.data} start={Math.min(viewing, saved.data.length - 1)} setList={saved.setData} onClose={closeViewer} />
      )}
    </div>
  );
}
