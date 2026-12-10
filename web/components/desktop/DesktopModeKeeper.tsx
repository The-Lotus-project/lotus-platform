'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { applyDesktopMode, DESKTOP_MODE_KEY, readDesktopMode } from '@/lib/desktopMode';

/**
 * Keeps the viewport on the saved mode after every page change and when the
 * setting is changed in another tab.
 */
export default function DesktopModeKeeper() {
  const pathname = usePathname();
  useEffect(() => {
    applyDesktopMode(readDesktopMode());
  }, [pathname]);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === DESKTOP_MODE_KEY || e.key === null) applyDesktopMode(readDesktopMode());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  return null;
}
