'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import RightRail from './RightRail';
import SessionProvider from './SessionProvider';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import styles from './shell.module.css';

/**
 * Three-column frame shared by Feed, Profile and the other signed-in pages:
 * left menu, the page in the middle, events/community/marketplace on the right.
 */
export default function AppShell({ children }: { children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => setMenuOpen(false), [pathname]);

  return (
    <div data-lotus-app>
      <SessionProvider>
        <div className={styles.app}>
        <Sidebar open={menuOpen} onNavigate={() => setMenuOpen(false)} />
        {menuOpen && <button type="button" className={styles.scrim} aria-label="Close menu" onClick={() => setMenuOpen(false)} />}
        <main className={styles.center}>
          <TopBar onMenu={() => setMenuOpen(true)} />
          {children}
        </main>
        <RightRail />
        </div>
      </SessionProvider>
    </div>
  );
}
