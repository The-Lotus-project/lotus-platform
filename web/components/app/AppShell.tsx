'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { MenuIcon } from './AppIcons';
import { SECTION_TABS, isTabActive } from './nav';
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
  const pathname = usePathname();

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
      <SessionProvider>
        <TopBar onMenu={() => setMenuOpen(true)} />
        <div className={styles.app}>
          <Sidebar open={menuOpen} onNavigate={() => setMenuOpen(false)} />
          {menuOpen && <button type="button" className={styles.scrim} aria-label="Close menu" onClick={() => setMenuOpen(false)} />}
          <main id="lotus-main" className={styles.center} tabIndex={-1}>
            {children}
          </main>
          <RightRail />
        </div>
        <nav className={styles.bottomNav} aria-label="Sections">
          {SECTION_TABS.map(({ label, href, Icon }) => {
            const on = isTabActive(href, pathname);
            return (
              <Link key={href} href={href} className={on ? styles.bottomOn : ''} aria-current={on ? 'page' : undefined}>
                <Icon />
                <span>{label}</span>
              </Link>
            );
          })}
          <button type="button" onClick={() => setMenuOpen(true)} aria-label="Open menu" aria-controls="lotus-menu" aria-expanded={menuOpen}>
            <MenuIcon />
            <span>Menu</span>
          </button>
        </nav>
      </SessionProvider>
    </div>
  );
}
