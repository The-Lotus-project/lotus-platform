'use client';

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { REEL_ASPECT, REEL_MAX_SECONDS, type ReelPlan, type ReelSource } from '@/lib/reelRender';
import styles from './cropper.module.css';

export interface ReelEditorResult {
  plan: ReelPlan;
  natural: { w: number; h: number };
  /** Length of the chosen video file (0 for a photo). */
  fileSeconds: number;
}

/**
 * Reel crop step (15 Dec): the photo or video sits in a 9:16 portrait frame. Drag to choose the
 * part to keep and zoom with the slider. Start and End sliders pick the part of the video to keep
 * (up to 60 seconds). Reports every change through `onChange`.
 */
export default function ReelEditor({
  source,
  photoSeconds,
  hasAudio,
  onChange,
  onError,
}: {
  source: ReelSource;
  /** How long a photo reel lasts (the chosen audio's length, or 15 s). */
  photoSeconds: number;
  hasAudio: boolean;
  onChange: (r: ReelEditorResult) => void;
  onError: (message: string) => void;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [fileSeconds, setFileSeconds] = useState(0);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const centred = useRef(false);
  const isVideo = source.kind === 'video';

  useEffect(() => {
    const url = URL.createObjectURL(source.file);
    setSrc(url);
    setNatural(null);
    setZoom(1);
    setStart(0);
    setEnd(0);
    centred.current = false;
    return () => URL.revokeObjectURL(url);
  }, [source]);

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const base = natural && box.w ? Math.max(box.w / natural.w, box.h / natural.h) : 1;
  const scale = base * zoom;
  const dw = natural ? natural.w * scale : 0;
  const dh = natural ? natural.h * scale : 0;

  const clamp = useCallback(
    (p: { x: number; y: number }) => ({ x: Math.min(0, Math.max(box.w - dw, p.x)), y: Math.min(0, Math.max(box.h - dh, p.y)) }),
    [box.w, box.h, dw, dh],
  );

  useEffect(() => {
    if (!natural || !box.w) return;
    if (!centred.current) {
      centred.current = true;
      setPos({ x: (box.w - dw) / 2, y: (box.h - dh) / 2 });
    } else setPos((p) => clamp(p));
  }, [natural, box.w, box.h, dw, dh, clamp]);

  // The part of the video to keep (16 Dec): from `start` to `end`, at most 60 seconds, at least 1.
  const stop = end > 0 ? end : Math.min(fileSeconds, REEL_MAX_SECONDS);
  const duration = isVideo ? Math.max(1, Math.min(REEL_MAX_SECONDS, stop - start)) : photoSeconds;
  const moveStart = (v: number) => {
    const s0 = Math.min(Math.max(0, v), Math.max(0, fileSeconds - 1));
    setStart(s0);
    // Keep the end after the start and no more than 60 seconds later.
    setEnd(Math.min(Math.max(stop, s0 + 1), s0 + REEL_MAX_SECONDS, fileSeconds));
  };
  const moveEnd = (v: number) => {
    const e0 = Math.min(Math.max(1, v), fileSeconds);
    setEnd(e0);
    if (e0 - start > REEL_MAX_SECONDS) setStart(e0 - REEL_MAX_SECONDS);
    else if (e0 - start < 1) setStart(Math.max(0, e0 - 1));
  };

  // Tell the parent what will be kept.
  useEffect(() => {
    if (!natural || !box.w || !scale) return;
    onChange({
      plan: { crop: { sx: -pos.x / scale, sy: -pos.y / scale, sw: box.w / scale, sh: box.h / scale }, start, duration },
      natural,
      fileSeconds,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [natural, box.w, box.h, scale, pos.x, pos.y, start, duration, fileSeconds]);

  // The preview plays the part that will be kept, again and again.
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !isVideo) return;
    v.currentTime = start;
    const loop = () => {
      if (v.currentTime >= stop || v.currentTime < start - 0.5) v.currentTime = start;
    };
    v.addEventListener('timeupdate', loop);
    return () => v.removeEventListener('timeupdate', loop);
  }, [start, stop, isVideo]);

  const zoomTo = (z: number) => {
    const next = Math.min(4, Math.max(1, z));
    const cx = box.w / 2;
    const cy = box.h / 2;
    const k = next / zoom;
    setZoom(next);
    setPos((p) => {
      const ndw = (natural?.w ?? 0) * base * next;
      const ndh = (natural?.h ?? 0) * base * next;
      return { x: Math.min(0, Math.max(box.w - ndw, cx - (cx - p.x) * k)), y: Math.min(0, Math.max(box.h - ndh, cy - (cy - p.y) * k)) };
    });
  };

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y };
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (d) setPos(clamp({ x: d.px + e.clientX - d.x, y: d.py + e.clientY - d.y }));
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

  const mediaStyle = { width: dw, height: dh, transform: `translate(${pos.x}px, ${pos.y}px)` };
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  return (
    <div className={styles.wrap}>
      <p className={styles.help}>Reels are portrait (9:16). Drag to choose what to keep, and use the slider to zoom.</p>
      <div
        ref={frame}
        className={`${styles.frame} ${styles.reelFrame}`}
        style={{ aspectRatio: String(REEL_ASPECT) }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onKeyDown={onKey}
        tabIndex={0}
        role="application"
        aria-label="Crop area. Use the arrow keys to move and + or − to zoom."
      >
        {src &&
          (isVideo ? (
            <video
              ref={videoRef}
              src={src}
              muted
              autoPlay
              loop
              playsInline
              style={natural ? mediaStyle : { opacity: 0 }}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (!v.videoWidth) return onError('This video could not be opened. Please choose another one.');
                setFileSeconds(Number.isFinite(v.duration) ? v.duration : 0);
                setNatural({ w: v.videoWidth, h: v.videoHeight });
              }}
              onError={() => onError('This video could not be opened. Please choose another one.')}
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={src}
              alt=""
              draggable={false}
              style={natural ? mediaStyle : { opacity: 0 }}
              onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
              onError={() => onError('This picture could not be opened. Please choose another one.')}
            />
          ))}
      </div>
      <label className={styles.zoom}>
        <span>Zoom</span>
        <input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => zoomTo(Number(e.target.value))} />
      </label>
      {isVideo && fileSeconds > 1 && (
        <>
          <label className={styles.zoom}>
            <span>Start {fmt(start)}</span>
            <input type="range" min={0} max={Math.max(0, fileSeconds - 1)} step={0.1} value={start} onChange={(e) => moveStart(Number(e.target.value))} aria-label="Start of the part to keep" />
          </label>
          <label className={styles.zoom}>
            <span>End {fmt(stop)}</span>
            <input type="range" min={1} max={fileSeconds} step={0.1} value={stop} onChange={(e) => moveEnd(Number(e.target.value))} aria-label="End of the part to keep" />
          </label>
        </>
      )}
      <p className={styles.help}>
        {isVideo
          ? `Keeping ${fmt(start)} to ${fmt(start + duration)} (${Math.round(duration)} seconds of ${fmt(fileSeconds)}). Reels can be up to 60 seconds.`
          : `This photo shows for ${Math.round(photoSeconds)} seconds${hasAudio ? ', as long as its audio' : ' (or as long as the audio you add, up to 60 seconds)'}.`}
      </p>
    </div>
  );
}
