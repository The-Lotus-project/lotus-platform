'use client';

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useT } from '@/components/app/Preferences';
import styles from './cropper.module.css';

type Props = {
  file: File;
  /** Width / height of the result, e.g. 1 for a profile photo, 4 for a cover. */
  aspect: number;
  /** Size of the saved image in pixels (the long side follows the aspect). */
  outputWidth: number;
  round?: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (cropped: File) => void;
};

/**
 * Crop before upload: drag to position, zoom with the slider (or arrow keys and + / −),
 * then see a preview of exactly what will be saved before confirming.
 * Runs in the browser with a canvas; no extra services.
 */
export default function ImageCropper({ file, aspect, outputWidth, round = false, busy = false, onCancel, onConfirm }: Props) {
  const t = useT();
  const frame = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const [preview, setPreview] = useState<{ url: string; file: File } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    const im = new Image();
    im.onload = () => setImg(im);
    im.onerror = () => setError(t('This image could not be opened. Please choose another one.'));
    im.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file, t]);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview.url);
  }, [preview]);

  // Measure the crop frame (it follows the dialog width).
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [preview]);

  const base = img && box.w ? Math.max(box.w / img.naturalWidth, box.h / img.naturalHeight) : 1;
  const scale = base * zoom;
  const dw = img ? img.naturalWidth * scale : 0;
  const dh = img ? img.naturalHeight * scale : 0;

  const clamp = useCallback(
    (p: { x: number; y: number }) => ({
      x: Math.min(0, Math.max(box.w - dw, p.x)),
      y: Math.min(0, Math.max(box.h - dh, p.y)),
    }),
    [box.w, box.h, dw, dh],
  );

  // Centre the image when it loads or the frame changes size; keep it covering the frame when zooming.
  const centred = useRef(false);
  useEffect(() => {
    if (!img || !box.w) return;
    if (!centred.current) {
      centred.current = true;
      setPos({ x: (box.w - dw) / 2, y: (box.h - dh) / 2 });
    } else setPos((p) => clamp(p));
  }, [img, box.w, box.h, dw, dh, clamp]);

  const zoomTo = (z: number) => {
    const next = Math.min(4, Math.max(1, z));
    // Zoom around the centre of the frame.
    const cx = box.w / 2;
    const cy = box.h / 2;
    const k = next / zoom;
    setZoom(next);
    setPos((p) => {
      const nx = cx - (cx - p.x) * k;
      const ny = cy - (cy - p.y) * k;
      const ndw = (img?.naturalWidth ?? 0) * base * next;
      const ndh = (img?.naturalHeight ?? 0) * base * next;
      return { x: Math.min(0, Math.max(box.w - ndw, nx)), y: Math.min(0, Math.max(box.h - ndh, ny)) };
    });
  };

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y };
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    setPos(clamp({ x: d.px + e.clientX - d.x, y: d.py + e.clientY - d.y }));
  };
  const onUp = () => {
    drag.current = null;
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 40 : 10;
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[e.key]) {
      e.preventDefault();
      setPos((p) => clamp({ x: p.x + moves[e.key][0], y: p.y + moves[e.key][1] }));
    } else if (e.key === '+' || e.key === '=') zoomTo(zoom + 0.1);
    else if (e.key === '-') zoomTo(zoom - 0.1);
  };

  const crop = () => {
    if (!img || !box.w) return;
    const outW = outputWidth;
    const outH = Math.round(outputWidth / aspect);
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return setError(t('Cropping is not available in this browser.'));
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(img, -pos.x / scale, -pos.y / scale, box.w / scale, box.h / scale, 0, 0, outW, outH);
    canvas.toBlob(
      (blob) => {
        if (!blob) return setError(t('Cropping is not available in this browser.'));
        const name = file.name.replace(/\.[^.]+$/, '') || 'photo';
        const out = new File([blob], `${name}.jpg`, { type: 'image/jpeg' });
        setPreview({ url: URL.createObjectURL(out), file: out });
      },
      'image/jpeg',
      0.9,
    );
  };

  if (error) return <p className={styles.error} role="alert">{error}</p>;

  if (preview)
    return (
      <div className={styles.wrap}>
        <p className={styles.help}>{t('Preview: this is how it will look.')}</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={preview.url} alt={t('Preview')} className={`${styles.preview} ${round ? styles.round : ''}`} style={{ aspectRatio: String(aspect) }} />
        <div className={styles.actions}>
          <button type="button" className={styles.ghost} onClick={() => setPreview(null)} disabled={busy}>
            {t('Back to cropping')}
          </button>
          <button type="button" className={styles.primary} onClick={() => onConfirm(preview.file)} disabled={busy}>
            {busy ? t('Saving…') : t('Save')}
          </button>
        </div>
      </div>
    );

  return (
    <div className={styles.wrap}>
      <p className={styles.help}>{t('Drag the picture to position it, and use the slider to zoom.')}</p>
      <div
        ref={frame}
        className={`${styles.frame} ${round ? styles.roundFrame : ''}`}
        style={{ aspectRatio: String(aspect) }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onKeyDown={onKey}
        tabIndex={0}
        role="application"
        aria-label={t('Crop area. Use the arrow keys to move the picture and + or − to zoom.')}
      >
        {src && img && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" draggable={false} style={{ width: dw, height: dh, transform: `translate(${pos.x}px, ${pos.y}px)` }} />
        )}
        {round && <span className={styles.mask} aria-hidden />}
      </div>
      <label className={styles.zoom}>
        <span>{t('Zoom')}</span>
        <input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => zoomTo(Number(e.target.value))} />
      </label>
      <div className={styles.actions}>
        <button type="button" className={styles.ghost} onClick={onCancel}>
          {t('Cancel')}
        </button>
        <button type="button" className={styles.primary} onClick={crop} disabled={!img}>
          {t('Crop and preview')}
        </button>
      </div>
    </div>
  );
}
