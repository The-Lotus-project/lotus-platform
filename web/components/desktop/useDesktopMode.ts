'use client';

import { useEffect, useState } from 'react';
import { DESKTOP_MODE_EVENT, readDesktopMode, setDesktopMode } from '@/lib/desktopMode';

/** Desktop Mode state for a switch: [on, set]. */
export function useDesktopMode(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    setOn(readDesktopMode());
    const onChange = () => setOn(readDesktopMode());
    window.addEventListener(DESKTOP_MODE_EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener(DESKTOP_MODE_EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }, []);
  return [on, setDesktopMode];
}
