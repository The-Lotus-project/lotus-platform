'use client';

import { useEffect, useRef } from 'react';
import { recordAdEvent } from '@/lib/lotus/revenueApi';

/**
 * Counts an advertisement as seen once at least half of it has been on screen
 * for a second (once per member per day; the database keeps no identity).
 * Returns a ref for the ad's element and a click handler.
 */
export function useAdTracking<T extends HTMLElement>(adId: string) {
  const ref = useRef<T | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) {
          timer ??= setTimeout(() => {
            recordAdEvent(adId, 'impression');
            io.disconnect();
          }, 1000);
        } else if (timer) {
          clearTimeout(timer);
          timer = null;
        }
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => {
      if (timer) clearTimeout(timer);
      io.disconnect();
    };
  }, [adId]);
  return { ref, onClick: () => recordAdEvent(adId, 'click') };
}
