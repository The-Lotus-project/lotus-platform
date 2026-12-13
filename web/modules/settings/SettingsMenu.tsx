'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { ChevronIcon, DownloadIcon, FileTextIcon, GearIcon, InfoIcon, LanguageIcon, LockIcon, MegaphoneIcon, MoonIcon, ShieldIcon, StoreIcon, UserIcon, UsersIcon } from '@/components/app/AppIcons';
import { usePrefs } from '@/components/app/Preferences';
import { PageHeader } from '@/components/ui/States';
import ui from '@/components/ui/ui.module.css';
import { useTerms } from '@/components/TermsProvider';
import { LANGUAGES } from '@/lib/i18n';
import styles from './settings.module.css';

/**
 * Settings home, in two groups (13 Dec update):
 *  - Your content: Profile settings, Community settings, Marketplace settings, Marketplace & Ad booking;
 *  - LOTUS settings (platform-wide): General Settings, Terms & Privacy, Terms & User Policy,
 *    Security & Privacy, About, Dark Mode, Install and Language.
 */
export default function SettingsMenu() {
  const { t, theme, setTheme, lang } = usePrefs();
  const { openTerms } = useTerms();
  const dark = theme === 'dark';

  return (
    <div className={ui.page}>
      <PageHeader eyebrow="Account" title="Settings" subtitle="Manage your account, privacy and how LOTUS looks on this device." />

      <p className={styles.groupTitle}>{t('Your content')}</p>
      <nav className={`${ui.card} ${styles.menu}`} aria-label={t('Content settings')}>
        <Row href="/settings/profile" icon={<UserIcon />} title={t('Profile settings')} text={t('Your profile details and who can see your About, Soulmates and Present Address')} main />
        <Row href="/settings/communities" icon={<UsersIcon />} title={t('Community settings')} text={t('Create communities, manage yours and answer Super Community requests')} main />
        <Row href="/settings/marketplace" icon={<StoreIcon />} title={t('Marketplace settings')} text={t('Your shop, your categories and the items you sell')} main />
        <Row href="/settings/bookings" icon={<MegaphoneIcon />} title={t('Marketplace & Ad booking')} text={t('Ask the LOTUS team to open your shop or book an advertisement')} main />
      </nav>

      <p className={styles.groupTitle}>{t('LOTUS settings')}</p>
      <nav className={`${ui.card} ${styles.menu}`} aria-label={t('Settings')}>
        <Row href="/settings/general" icon={<GearIcon />} title={t('General Settings')} text={t('Sign-in email, password, notifications, blocked members, sessions and account')} main />
        <Row onClick={() => openTerms('privacy')} icon={<LockIcon />} title={t('Terms & Privacy of LOTUS')} text={t('How LOTUS collects, uses and protects your information')} />
        <Row onClick={() => openTerms('terms')} icon={<FileTextIcon />} title={t('Terms & User Policy')} text={t('The rules for using LOTUS')} />
        <Row href="/settings/security-privacy" icon={<ShieldIcon />} title={t('Security & Privacy')} text={t('Password, sessions, blocked members and who can contact you')} />
        <Row href="/about" icon={<InfoIcon />} title={t('About LOTUS')} text={t('What LOTUS is and how to reach us')} />
        <div className={styles.menuRow}>
          <span className={styles.icon} aria-hidden>
            <MoonIcon />
          </span>
          <span className={styles.menuText}>
            <b id="dark-mode-label">{t('Dark Mode')}</b>
            <small>{t('Use dark colours on this device')}</small>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={dark}
            aria-labelledby="dark-mode-label"
            className={`${styles.switch} ${dark ? styles.switchOn : ''}`}
            onClick={() => setTheme(dark ? 'light' : 'dark')}
          >
            <span />
          </button>
        </div>
        <Row href="/settings/install" icon={<DownloadIcon />} title={t('Install LOTUS')} text={t('Add LOTUS to your phone or computer like an app')} />
        <Row
          href="/settings/language"
          icon={<LanguageIcon />}
          title={t('Language')}
          text={LANGUAGES.find((l) => l.code === lang)?.native ?? 'English'}
        />
      </nav>
    </div>
  );
}

function Row({ href, onClick, icon, title, text, main }: { href?: string; onClick?: () => void; icon: ReactNode; title: string; text: string; main?: boolean }) {
  const body = (
    <>
      <span className={styles.icon} aria-hidden>
        {icon}
      </span>
      <span className={styles.menuText}>
        <b>{title}</b>
        <small>{text}</small>
      </span>
      <ChevronIcon className={styles.chev} aria-hidden />
    </>
  );
  const cls = `${styles.menuRow} ${styles.menuLink} ${main ? styles.menuMain : ''}`;
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <button type="button" className={cls} onClick={onClick}>
      {body}
    </button>
  );
}
