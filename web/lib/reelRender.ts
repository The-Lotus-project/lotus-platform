/**
 * Reels (15 Dec): every reel is portrait 9:16 and at most 60 seconds long.
 * The crop step (components/media/ReelEditor.tsx) picks the part of a photo or video to keep;
 * this file turns that choice into the video file that is uploaded. It runs in the browser
 * (canvas + MediaRecorder), so it takes about as long as the reel itself.
 */

export const REEL_ASPECT = 9 / 16;
export const REEL_MAX_SECONDS = 60;
/** Length of a photo reel without added audio. With audio, the photo stays as long as the audio (up to 60 s). */
export const PHOTO_REEL_SECONDS = 15;
/** Size of the saved reel. 720 × 1280 keeps phones fast and files well under the 50 MB upload limit. */
const OUT_W = 720;
const OUT_H = 1280;

/** The part of the source to keep, in the source's own pixels. */
export interface ReelCrop {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export type ReelSource = { kind: 'image'; file: File } | { kind: 'video'; file: File };

export interface ReelPlan {
  crop: ReelCrop;
  /** Video only: where the kept part starts, in seconds. */
  start: number;
  /** Length of the reel in seconds (≤ 60). */
  duration: number;
}

/** True when the browser can make a video from a canvas (all current Chrome, Edge, Firefox and Safari). */
export function canRenderReels(): boolean {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype;
}

function pickMime(): string {
  // H.264 MP4 plays everywhere (iPhone too); then WebM (Chrome/Firefox without H.264); plain MP4 is Safari's H.264.
  const options = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
  return options.find((m) => MediaRecorder.isTypeSupported?.(m)) ?? '';
}

/**
 * A video that already is 9:16, uncropped, from the start and short enough can be uploaded as it is
 * (no quality loss, no waiting).
 */
export function needsRender(source: ReelSource, plan: ReelPlan, natural: { w: number; h: number }, fileSeconds: number): boolean {
  if (source.kind === 'image') return true;
  const fullFrame = plan.crop.sx < 1 && plan.crop.sy < 1 && Math.abs(plan.crop.sw - natural.w) < 2 && Math.abs(plan.crop.sh - natural.h) < 2;
  const portrait = Math.abs(natural.w / natural.h - REEL_ASPECT) < 0.01;
  return !(fullFrame && portrait && plan.start < 0.05 && fileSeconds <= REEL_MAX_SECONDS + 0.5);
}

const loadImage = (url: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('This picture could not be opened.'));
    im.src = url;
  });

const loadVideo = (url: string) =>
  new Promise<HTMLVideoElement>((resolve, reject) => {
    const v = document.createElement('video');
    v.playsInline = true;
    v.preload = 'auto';
    v.crossOrigin = 'anonymous';
    v.onloadeddata = () => resolve(v);
    v.onerror = () => reject(new Error('This video could not be opened.'));
    v.src = url;
  });

/** Makes the 9:16 reel video. `onProgress` gets 0…1. */
export async function renderReel(source: ReelSource, plan: ReelPlan, onProgress?: (p: number) => void): Promise<File> {
  if (!canRenderReels()) throw new Error('This browser cannot prepare reels. Please use an up-to-date Chrome, Edge, Firefox or Safari.');
  const mime = pickMime();
  const url = URL.createObjectURL(source.file);
  const canvas = document.createElement('canvas');
  canvas.width = OUT_W;
  canvas.height = OUT_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot prepare reels.');
  ctx.imageSmoothingQuality = 'high';
  const duration = Math.min(REEL_MAX_SECONDS, Math.max(1, plan.duration));
  const { sx, sy, sw, sh } = plan.crop;
  const stream = canvas.captureStream(30);
  let audioCtx: AudioContext | null = null;
  let video: HTMLVideoElement | null = null;
  let image: HTMLImageElement | null = null;

  try {
    if (source.kind === 'image') image = await loadImage(url);
    else {
      video = await loadVideo(url);
      // The video's own sound goes into the file (not to the speakers).
      try {
        audioCtx = new AudioContext();
        const dest = audioCtx.createMediaStreamDestination();
        audioCtx.createMediaElementSource(video).connect(dest);
        dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
      } catch {
        audioCtx = null; // no sound track: the reel is still made, silently
        video.muted = true;
      }
      video.currentTime = plan.start;
      await new Promise((r) => video!.addEventListener('seeked', r, { once: true }));
    }

    const draw = () => {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, OUT_W, OUT_H);
      const src = (image ?? video)!;
      ctx.drawImage(src, sx, sy, sw, sh, 0, 0, OUT_W, OUT_H);
    };
    draw();

    const recorder = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 2_500_000 });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const stopped = new Promise<void>((r) => (recorder.onstop = () => r()));

    recorder.start(1000);
    if (video) {
      await audioCtx?.resume();
      await video.play();
    }
    const began = performance.now();
    await new Promise<void>((resolve) => {
      const tick = () => {
        const elapsed = video ? video.currentTime - plan.start : (performance.now() - began) / 1000;
        onProgress?.(Math.min(1, elapsed / duration));
        if (elapsed >= duration || video?.ended) return resolve();
        draw();
        // A timer, not requestAnimationFrame, so it keeps going if the tab is in the background.
        setTimeout(tick, 1000 / 30);
      };
      tick();
    });
    video?.pause();
    recorder.stop();
    await stopped;
    onProgress?.(1);

    const type = (recorder.mimeType || mime || 'video/webm').split(';')[0];
    const ext = type === 'video/mp4' ? 'mp4' : 'webm';
    return new File(chunks, `reel.${ext}`, { type });
  } finally {
    stream.getTracks().forEach((t) => t.stop());
    audioCtx?.close().catch(() => undefined);
    URL.revokeObjectURL(url);
  }
}

/** Length of an audio file or link in seconds (0 when the browser cannot read it). */
export function audioSeconds(src: File | string): Promise<number> {
  return new Promise((resolve) => {
    const url = typeof src === 'string' ? src : URL.createObjectURL(src);
    const a = document.createElement('audio');
    const done = (n: number) => {
      if (typeof src !== 'string') URL.revokeObjectURL(url);
      resolve(Number.isFinite(n) ? n : 0);
    };
    a.preload = 'metadata';
    a.onloadedmetadata = () => done(a.duration);
    a.onerror = () => done(0);
    a.src = url;
  });
}
