'use client';

import Link from 'next/link';
import { usePrefs } from '@/components/app/Preferences';
import { useSession } from '@/components/app/SessionProvider';
import { PageHeader } from '@/components/ui/States';
import ui from '@/components/ui/ui.module.css';
import { LANGUAGES, translate } from '@/lib/i18n';
import styles from './settings.module.css';

/** Language for LOTUS menus, buttons, settings and page titles on this device. */
export default function LanguageView() {
  const { lang, setLang, t } = usePrefs();
  const { notify } = useSession();
  return (
    <div className={ui.page}>
      <Link href="/settings" className={styles.back}>
        ← {t('Settings')}
      </Link>
      <PageHeader eyebrow="Settings" title="Language" subtitle="Choose the language for LOTUS menus, buttons and settings." />
      <section className={ui.card}>
        <div className={styles.choices} role="radiogroup" aria-label={t('Language')}>
          {LANGUAGES.map((l) => (
            <label key={l.code} className={`${styles.choice} ${lang === l.code ? styles.choiceOn : ''}`}>
              <input
                type="radio"
                name="lotus-language"
                checked={lang === l.code}
                onChange={() => {
                  setLang(l.code);
                  notify(translate(l.code, 'Language changed.'));
                }}
              />
              <span lang={l.code}>
                <b>{l.native}</b> {l.code !== 'en' && <small>({l.label})</small>}
              </span>
            </label>
          ))}
        </div>
        <p className={ui.hint} style={{ marginTop: '1.4rem' }}>
          {t('Posts, comments and messages stay in the language their authors wrote them in.')}
        </p>
      </section>
    </div>
  );
}
