'use client';

import Link from 'next/link';
import { useT } from '@/components/app/Preferences';
import { PageHeader } from '@/components/ui/States';
import ui from '@/components/ui/ui.module.css';
import { useTerms } from '@/components/TermsProvider';
import styles from './settings.module.css';

const PILLARS = [
  { title: 'Connect', text: 'Connect with like-minded people' },
  { title: 'Learn', text: 'Learn new knowledge from experts' },
  { title: 'Practice', text: 'Practise daily with guided habits' },
  { title: 'Grow', text: 'Grow and track your progress' },
];

/** About LOTUS, written from the text LOTUS already uses on its welcome pages. */
export default function AboutView() {
  const t = useT();
  const { openTerms } = useTerms();
  return (
    <div className={ui.page}>
      <Link href="/settings" className={styles.back}>
        ← {t('Settings')}
      </Link>
      <PageHeader eyebrow="Settings" title="About LOTUS" />
      <section className={ui.card}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/lotus-combo-mark.png" alt="LOTUS" className={styles.aboutLogo} width={600} height={774} />
        <p className={styles.aboutTag}>{t('A Spiritual Social Community')}</p>
        <p className={ui.prose} style={{ textAlign: 'center' }}>
          {t('A calm place to meet people, gain knowledge, practise every day and grow into your best self.')}
        </p>
        <div className={styles.pillars}>
          {PILLARS.map((p) => (
            <div key={p.title}>
              <b>{t(p.title)}</b>
              <span>{t(p.text)}</span>
            </div>
          ))}
        </div>
        <div className={ui.row} style={{ marginTop: '1.8rem', justifyContent: 'center' }}>
          <button type="button" className={ui.btnGhost} onClick={() => openTerms('terms')}>
            {t('Terms & User Policy')}
          </button>
          <button type="button" className={ui.btnGhost} onClick={() => openTerms('privacy')}>
            {t('Terms & Privacy of LOTUS')}
          </button>
          <Link href="/feedback" className={ui.btn}>
            {t('Contact us through Feedback')}
          </Link>
        </div>
      </section>
    </div>
  );
}
