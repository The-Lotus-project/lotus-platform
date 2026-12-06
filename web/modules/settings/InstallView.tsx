'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { DownloadIcon } from '@/components/app/AppIcons';
import { useT } from '@/components/app/Preferences';
import { useSession } from '@/components/app/SessionProvider';
import { PageHeader } from '@/components/ui/States';
import ui from '@/components/ui/ui.module.css';
import styles from './settings.module.css';

/** The browser's install event (Chrome, Edge, Samsung Internet, Android). */
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

/**
 * Install LOTUS: uses the browser's own install prompt where there is one,
 * and shows the Add to Home Screen steps where there is not (Safari on iPhone and iPad).
 */
export default function InstallView() {
  const t = useT();
  const { notify } = useSession();
  const [prompt, setPrompt] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [ios, setIos] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    setInstalled(standalone);
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = async () => {
    if (!prompt) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    setPrompt(null);
    if (outcome === 'accepted') notify(t('LOTUS is being installed.'));
  };

  return (
    <div className={ui.page}>
      <Link href="/settings" className={styles.back}>
        ← {t('Settings')}
      </Link>
      <PageHeader eyebrow="Settings" title="Install LOTUS" subtitle="Open LOTUS from your home screen or desktop, like an app." />
      <section className={ui.card}>
        {installed ? (
          <p className={ui.prose}>{t('LOTUS is installed on this device. Open it from your home screen or app list.')}</p>
        ) : prompt ? (
          <>
            <p className={ui.prose}>{t('Your browser can install LOTUS on this device.')}</p>
            <div className={ui.row} style={{ marginTop: '1.4rem' }}>
              <button type="button" className={ui.btn} onClick={install}>
                <DownloadIcon /> {t('Install LOTUS')}
              </button>
            </div>
          </>
        ) : ios ? (
          <>
            <p className={ui.prose}>{t('On iPhone and iPad, install LOTUS from Safari:')}</p>
            <ol className={styles.steps}>
              <li>{t('Tap the Share button at the bottom of Safari.')}</li>
              <li>{t('Choose “Add to Home Screen”.')}</li>
              <li>{t('Tap “Add”.')}</li>
            </ol>
          </>
        ) : (
          <>
            <p className={ui.prose}>{t('To install LOTUS:')}</p>
            <ol className={styles.steps}>
              <li>{t('Chrome or Edge on a computer: click the install icon at the right end of the address bar.')}</li>
              <li>{t('Chrome on Android: open the ⋮ menu and choose “Install app” or “Add to Home screen”.')}</li>
              <li>{t('Safari on a Mac: choose File → Add to Dock.')}</li>
            </ol>
          </>
        )}
      </section>
    </div>
  );
}
