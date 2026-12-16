'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';

/**
 * Keeps a reel's added audio (own file or LOTUS library) in step with its video:
 * it plays and pauses with the video, with sound on (see useSoundOn). The video's own
 * sound stays off while added audio plays.
 */
export function useReelAudio(video: RefObject<HTMLVideoElement | null>, audioUrl: string | undefined, muted: boolean) {
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const v = video.current;
    const a = audio.current;
    if (!v || !a || !audioUrl) return;
    const play = () => a.play().catch(() => undefined);
    const pause = () => a.pause();
    v.addEventListener('play', play);
    v.addEventListener('pause', pause);
    if (!v.paused) play();
    return () => {
      v.removeEventListener('play', play);
      v.removeEventListener('pause', pause);
      a.pause();
    };
  }, [video, audioUrl]);
  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    a.muted = muted;
    // Sound was just allowed while the video plays: start the added audio too.
    if (!muted && video.current && !video.current.paused && a.paused) a.play().catch(() => undefined);
  }, [muted, video]);
  const element = audioUrl ? (
    <audio ref={audio} src={audioUrl} loop preload="auto" />
  ) : null;
  return { element };
}

/*
 * Sound is always on (15 Dec). Browsers only let a page play sound after the member has tapped or
 * clicked on it once; until then a reel starts silently, and the first tap anywhere turns sound on
 * for every reel. There is no mute button.
 */
let soundAllowed = false;
export const isSoundAllowed = () => soundAllowed;
const soundListeners = new Set<() => void>();
export function allowSound() {
  if (soundAllowed) return;
  soundAllowed = true;
  soundListeners.forEach((f) => f());
}
export function useSoundOn(): boolean {
  const [on, setOn] = useState(soundAllowed);
  useEffect(() => {
    const sync = () => setOn(true);
    soundListeners.add(sync);
    const unlock = () => allowSound();
    document.addEventListener('pointerdown', unlock, { once: true });
    document.addEventListener('keydown', unlock, { once: true });
    return () => {
      soundListeners.delete(sync);
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
    };
  }, []);
  return on;
}

/** Plays with sound when the browser allows it, otherwise silently until the first tap. */
export function playWithSound(el: HTMLVideoElement, soundOn: boolean, hasOwnAudio: boolean) {
  el.muted = hasOwnAudio || !soundOn;
  return el.play().catch((err: unknown) => {
    if (err instanceof DOMException && err.name === 'NotAllowedError' && !el.muted) {
      el.muted = true;
      return el.play();
    }
    throw err;
  });
}
