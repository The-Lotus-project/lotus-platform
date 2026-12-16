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

/** Sound of the reel (16 Dec): 1 = as it is, 0 = silent, up to 2 = twice as loud. */
export interface ReelSound {
  /** The video's own sound. */
  videoVolume: number;
  /** Added audio (own file or LOTUS library), mixed into the reel. */
  audio?: { url: string; volume: number } | null;
}

export const VOLUME_MAX = 2;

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
export function needsRender(source: ReelSource, plan: ReelPlan, natural: { w: number; h: number }, fileSeconds: number, sound?: ReelSound): boolean {
  if (source.kind === 'image') return true;
  if (sound && (sound.audio || Math.abs(sound.videoVolume - 1) > 0.01)) return true;
  const fullFrame = plan.crop.sx < 1 && plan.crop.sy < 1 && Math.abs(plan.crop.sw - natural.w) < 2 && Math.abs(plan.crop.sh - natural.h) < 2;
  const portrait = Math.abs(natural.w / natural.h - REEL_ASPECT) < 0.01;
  const whole = plan.start < 0.05 && plan.duration >= fileSeconds - 0.3;
  return !(fullFrame && portrait && whole && fileSeconds <= REEL_MAX_SECONDS + 0.5);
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
export async function renderReel(source: ReelSource, plan: ReelPlan, onProgress?: (p: number) => void, sound: ReelSound = { videoVolume: 1 }): Promise<File> {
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
  let added: AudioBufferSourceNode | null = null;

  try {
    // Sound: the video's own sound and any added audio, each at its chosen volume, mixed into
    // the file (not played on the speakers).
    let dest: MediaStreamAudioDestinationNode | null = null;
    const needSound = source.kind === 'video' || !!sound.audio;
    if (needSound) {
      try {
        audioCtx = new AudioContext();
        dest = audioCtx.createMediaStreamDestination();
      } catch {
        audioCtx = null;
      }
    }
    const gain = (v: number) => {
      const g = audioCtx!.createGain();
      g.gain.value = Math.min(VOLUME_MAX, Math.max(0, v));
      g.connect(dest!);
      return g;
    };

    if (source.kind === 'image') image = await loadImage(url);
    else {
      video = await loadVideo(url);
      if (audioCtx && dest) {
        try {
          audioCtx.createMediaElementSource(video).connect(gain(sound.videoVolume));
        } catch {
          video.muted = true; // no sound track: the reel is still made
        }
      } else video.muted = true;
      video.currentTime = plan.start;
      await new Promise((r) => video!.addEventListener('seeked', r, { once: true }));
    }
    if (sound.audio && audioCtx && dest) {
      const res = await fetch(sound.audio.url);
      if (!res.ok) throw new Error('The added audio could not be loaded. Please try again.');
      const buffer = await audioCtx.decodeAudioData(await res.arrayBuffer());
      added = audioCtx.createBufferSource();
      added.buffer = buffer;
      added.loop = true;
      added.connect(gain(sound.audio.volume));
    }
    if (dest) dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));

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
    await audioCtx?.resume();
    added?.start();
    if (video) await video.play();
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
    added?.stop();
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
