'use client';

import Link from 'next/link';
import { useT } from '@/components/app/Preferences';
import { PageHeader } from '@/components/ui/States';
import ui from '@/components/ui/ui.module.css';
import { useTerms } from '@/components/TermsProvider';
import { BlockedSection, PreferencesSection } from './PrivacySections';
import { PasswordSection, SessionsSection } from './SettingsView';
import styles from './settings.module.css';

/** Security & Privacy: the account-protection and privacy tools, together on one page. */
export default function SecurityPrivacyView() {
  const t = useT();
  const { openTerms } = useTerms();
  return (
    <div className={ui.page}>
      <Link href="/settings" className={styles.back}>
        ← {t('Settings')}
      </Link>
      <PageHeader eyebrow="Settings" title="Security & Privacy" subtitle="Protect your account and choose who can reach you." />

      <section className={ui.card} aria-label={t('How LOTUS protects you')}>
        <ul className={styles.steps}>
          <li>{t('Your email address is private. Only you can see it.')}</li>
          <li>{t('You choose who can see your About, Soulmates and Present Address in Profile settings. Your Dashboard, Courses, Badges and Activity are private.')}</li>
          <li>{t('Messages and their photos can only be opened by the people in the conversation.')}</li>
          <li>{t('Blocked members cannot message you, and you no longer see each other’s posts or stories.')}</li>
        </ul>
        <div className={ui.row} style={{ marginTop: '1.4rem' }}>
          <button type="button" className={ui.btnGhost} onClick={() => openTerms('privacy')}>
            {t('Read the Privacy Policy')}
          </button>
        </div>
      </section>

      <PasswordSection />
      <SessionsSection />
      <PreferencesSection />
      <BlockedSection />
    </div>
  );
}
