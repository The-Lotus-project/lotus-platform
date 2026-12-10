'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { DownloadIcon } from '@/components/app/AppIcons';
import { useT } from '@/components/app/Preferences';
import { useSession } from '@/components/app/SessionProvider';
import { PageHeader } from '@/components/ui/States';
import ui from '@/components/ui/ui.module.css';
import { PWA_CHANGE_EVENT, getInstallPrompt, installedThisVisit, isAppleMobile, isMacSafari, isStandalone, promptInstall } from '@/lib/pwa';
import styles from './settings.module.css';

/**
 * Install LOTUS: uses the browser's own install window where there is one,
 * and shows the Add to Home Screen steps where there is not (Safari on iPhone and iPad).
 * The browser's install offer is remembered from page load by lib/pwa.ts, so the
 * button also appears when this page is opened later in the visit.
 */
export default function InstallView() {
  const t = useT();
  const { notify } = useSession();
  const [canPrompt, setCanPrompt] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [ios, setIos] = useState(false);
  const [macSafari, setMacSafari] = useState(false);

  useEffect(() => {
    setIos(isAppleMobile());
    setMacSafari(isMacSafari());
    const sync = () => {
      setInstalled(isStandalone() || installedThisVisit());
      setCanPrompt(!!getInstallPrompt());
    };
    sync();
    window.addEventListener(PWA_CHANGE_EVENT, sync);
    const mq = window.matchMedia('(display-mode: standalone)');
    mq.addEventListener?.('change', sync);
    return () => {
      window.removeEventListener(PWA_CHANGE_EVENT, sync);
      mq.removeEventListener?.('change', sync);
    };
  }, []);

  const install = async () => {
    if (await promptInstall()) notify(t('LOTUS is being installed.'));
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
        ) : canPrompt ? (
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
        ) : macSafari ? (
          <>
            <p className={ui.prose}>{t('To install LOTUS:')}</p>
            <ol className={styles.steps}>
              <li>{t('Safari on a Mac: choose File → Add to Dock.')}</li>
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
            <p className={ui.prose} style={{ marginTop: '1rem' }}>
              {t('If LOTUS is already installed, open it from your app list, Start menu, Dock or home screen.')}
            </p>
          </>
        )}
      </section>
    </div>
  );
}
