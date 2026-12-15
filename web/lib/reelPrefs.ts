'use client';

import { useEffect, useState } from 'react';

/**
 * Reels auto-play, chosen in Settings > Reels settings. Saved on this device (like Dark Mode).
 * On by default: reels start playing (muted, as browsers require) as soon as you open Reels.
 */
const KEY = 'lotus-reels-autoplay';
const EVENT = 'lotus-reels-autoplay';

export function getReelsAutoplay(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setReelsAutoplay(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    /* private mode: the choice lasts for this page only */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function useReelsAutoplay(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const sync = () => setOn(getReelsAutoplay());
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return [on, setReelsAutoplay];
}
