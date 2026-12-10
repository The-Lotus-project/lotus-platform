'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { applyDesktopSite } from '@/lib/desktopMode';

/**
 * Keeps the layout in step with the browser's "Desktop site" option (lib/desktopMode.ts)
 * after every page change, on rotation and on resize.
 */
export default function DesktopModeKeeper() {
  const pathname = usePathname();
  useEffect(() => {
    applyDesktopSite();
  }, [pathname]);
  useEffect(() => {
    window.addEventListener('resize', applyDesktopSite);
    window.addEventListener('orientationchange', applyDesktopSite);
    return () => {
      window.removeEventListener('resize', applyDesktopSite);
      window.removeEventListener('orientationchange', applyDesktopSite);
    };
  }, []);
  return null;
}
