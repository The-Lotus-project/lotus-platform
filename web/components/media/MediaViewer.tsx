'use client';

import { useEffect, useRef, useState, type ImgHTMLAttributes, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon } from '@/components/app/AppIcons';
import styles from './viewer.module.css';

export interface ViewerItem {
  src: string;
  kind?: 'image' | 'video';
  alt?: string;
}

/**
 * Full-screen viewer for any picture or video on LOTUS (15 Dec): profile photos, covers,
 * community pictures, post photos and videos, marketplace photos and reels.
 * Fills the screen (and uses the browser's full-screen mode where it can). Closes with ×, Esc,
 * a tap on the dark background, or the browser's own "exit full screen".
 */
export default function MediaViewer({ items, start = 0, onClose }: { items: ViewerItem[]; start?: number; onClose: () => void }) {
  const [index, setIndex] = useState(Math.min(Math.max(start, 0), items.length - 1));
  const root = useRef<HTMLDivElement>(null);
  const entered = useRef(false);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  const many = items.length > 1;
  const item = items[index];

  useEffect(() => {
    const el = root.current;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
      if (e.key === 'ArrowRight' && many) setIndex((i) => (i + 1) % items.length);
      if (e.key === 'ArrowLeft' && many) setIndex((i) => (i - 1 + items.length) % items.length);
    };
    // Leaving the browser's full-screen mode (Esc, back gesture) also closes the viewer.
    const onFull = () => {
      if (document.fullscreenElement) entered.current = true;
      else if (entered.current) close.current();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onFull);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    el?.requestFullscreen?.().catch(() => undefined);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onFull);
      document.body.style.overflow = overflow;
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined);
    };
  }, [items.length, many]);

  if (!item) return null;
  const stop = (e: MouseEvent) => e.stopPropagation();

  return createPortal(
    <div ref={root} className={styles.viewer} role="dialog" aria-modal="true" aria-label="Full screen view" onClick={onClose}>
      <button type="button" className={styles.close} onClick={onClose} aria-label="Close full screen">
        <CloseIcon />
      </button>
      {item.kind === 'video' ? (
        <video key={item.src} src={item.src} className={styles.media} controls autoPlay playsInline onClick={stop} />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={item.src} src={item.src} alt={item.alt ?? ''} className={styles.media} onClick={stop} />
      )}
      {many && (
        <div className={styles.nav} onClick={stop}>
          <button type="button" onClick={() => setIndex((i) => (i - 1 + items.length) % items.length)} aria-label="Previous">
            ‹
          </button>
          <span>
            {index + 1} / {items.length}
          </span>
          <button type="button" onClick={() => setIndex((i) => (i + 1) % items.length)} aria-label="Next">
            ›
          </button>
        </div>
      )}
    </div>,
    document.body,
  );
}

/** A picture that opens in the full-screen viewer when tapped. Takes the usual <img> props. */
export function ViewableImage({ src, alt = '', className, ...rest }: ImgHTMLAttributes<HTMLImageElement> & { src: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        {...rest}
        src={src}
        alt={alt}
        className={`${className ?? ''} ${styles.zoomable}`}
        role="button"
        tabIndex={0}
        title="View full screen"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen(true);
          }
        }}
      />
      {open && <MediaViewer items={[{ src, alt }]} onClose={() => setOpen(false)} />}
    </>
  );
}
