'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { ChevronIcon, DownloadIcon, FileTextIcon, GearIcon, InfoIcon, LanguageIcon, LaptopIcon, LockIcon, MoonIcon, ShieldIcon } from '@/components/app/AppIcons';
import { usePrefs } from '@/components/app/Preferences';
import { PageHeader } from '@/components/ui/States';
import ui from '@/components/ui/ui.module.css';
import { useTerms } from '@/components/TermsProvider';
import { useDesktopMode } from '@/components/desktop/useDesktopMode';
import { LANGUAGES } from '@/lib/i18n';
import styles from './settings.module.css';

/**
 * Settings home: General Settings (every earlier setting) and, underneath it,
 * Terms & Privacy, Terms & User Policy, Security & Privacy, About, Dark Mode, Desktop Mode, Install and Language.
 */
export default function SettingsMenu() {
  const { t, theme, setTheme, lang } = usePrefs();
  const { openTerms } = useTerms();
  const dark = theme === 'dark';
  const [desktop, setDesktop] = useDesktopMode();

  return (
    <div className={ui.page}>
      <PageHeader eyebrow="Account" title="Settings" subtitle="Manage your account, privacy and how LOTUS looks on this device." />

      <nav className={`${ui.card} ${styles.menu}`} aria-label={t('Settings')}>
        <Row href="/settings/general" icon={<GearIcon />} title={t('General Settings')} text={t('Profile, sign-in email, password, notifications, blocked members, sessions and account')} main />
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
        <div className={styles.menuRow}>
          <span className={styles.icon} aria-hidden>
            <LaptopIcon />
          </span>
          <span className={styles.menuText}>
            <b id="desktop-mode-label">{t('Desktop Mode')}</b>
            <small id="desktop-mode-note">
              {desktop ? t('Showing the full desktop layout on this device. Turn off to go back to Responsive Mode.') : t('Show the full LOTUS desktop layout on this device, even on a phone or tablet')}
            </small>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={desktop}
            aria-labelledby="desktop-mode-label"
            aria-describedby="desktop-mode-note"
            className={`${styles.switch} ${desktop ? styles.switchOn : ''}`}
            onClick={() => setDesktop(!desktop)}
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
