'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { MenuIcon } from './AppIcons';
import BackButton, { useBackTrail } from './BackButton';
import { SECTION_TABS, isTabActive } from './nav';
import PreferencesProvider, { useT } from './Preferences';
import RightRail from './RightRail';
import SessionProvider from './SessionProvider';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import styles from './shell.module.css';

/**
 * Frame shared by every signed-in page, as in the Newsfeed and Profile designs:
 * header with logo and section tabs; left menu, page in the middle, and the reserved right rail
 * (Upcoming Events, Community, Marketplace, Ad / Announcement). On tablets the rail moves under the
 * page; on phones the menu becomes a drawer and the section tabs move to a bottom bar.
 */
export default function AppShell({ children }: { children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  // Tablet and computer: the menu sits beside the page, and the Menu icon hides or shows it.
  const [menuHidden, setMenuHidden] = useState(false);
  const pathname = usePathname();
  const onMenu = () => {
    if (window.matchMedia('(max-width: 900px)').matches) setMenuOpen(true);
    else setMenuHidden((h) => !h);
  };

  useEffect(() => setMenuOpen(false), [pathname]);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  return (
    <div data-lotus-app>
      <a href="#lotus-main" className={styles.skip}>
        Skip to content
      </a>
      <PreferencesProvider>
      <SessionProvider>
        <TopBar onMenu={onMenu} menuOpen={!menuHidden} />
        <div className={`${styles.app} ${menuHidden ? styles.appNoMenu : ''}`}>
          <Sidebar open={menuOpen} onNavigate={() => setMenuOpen(false)} />
          {menuOpen && <button type="button" className={styles.scrim} aria-label="Close menu" onClick={() => setMenuOpen(false)} />}
          <main id="lotus-main" className={styles.center} tabIndex={-1}>
            <PageBack />
            {children}
          </main>
          <RightRail />
        </div>
        <BottomNav menuOpen={menuOpen} onMenu={onMenu} />
      </SessionProvider>
      </PreferencesProvider>
    </div>
  );
}

/** Phone bottom bar: the four sections plus the menu, icons only (names are in aria-label/title and follow the language). */
function BottomNav({ menuOpen, onMenu }: { menuOpen: boolean; onMenu: () => void }) {
  const pathname = usePathname();
  const t = useT();
  return (
    <nav className={styles.bottomNav} aria-label={t('Sections')}>
      {SECTION_TABS.map(({ label, href, Icon }) => {
        const on = isTabActive(href, pathname);
        return (
          <Link key={href} href={href} className={on ? styles.bottomOn : ''} aria-current={on ? 'page' : undefined} aria-label={t(label)} title={t(label)}>
            <Icon />
          </Link>
        );
      })}
      <button type="button" onClick={onMenu} aria-label={t('Menu')} title={t('Menu')} aria-controls="lotus-menu" aria-expanded={menuOpen}>
        <MenuIcon />
      </button>
    </nav>
  );
}

/** Step-by-step Back above every page except the four main sections (Feeds, Communities, Reels, Marketplace). */
function PageBack() {
  const pathname = usePathname();
  useBackTrail();
  if (SECTION_TABS.some((s) => s.href === pathname)) return null;
  return <BackButton className={styles.backBtn} />;
}
