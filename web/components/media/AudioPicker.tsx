'use client';

import { useEffect, useRef, useState } from 'react';
import { AUDIO_ACCEPT, AUDIO_MAX_MB, addAudioTrack, listAudioTracks, uploadAudio, type AudioTrack } from '@/lib/lotus/audioApi';
import { CloseIcon, MusicIcon, SearchIcon } from '@/components/app/AppIcons';
import { useSession } from '@/components/app/SessionProvider';
import ui from '@/components/ui/ui.module.css';
import { REEL_MAX_SECONDS, audioSeconds } from '@/lib/reelRender';
import styles from './audio.module.css';

/** 15 Dec: audio for reels and stories is at most 60 seconds long. Returns the message to show, or ''. */
async function tooLong(src: File | string): Promise<string> {
  const n = await audioSeconds(src);
  return n > REEL_MAX_SECONDS + 0.5 ? `Audio can be up to ${REEL_MAX_SECONDS} seconds long. This one is ${Math.round(n)} seconds.` : '';
}

export interface PickedAudio {
  url: string;
  label: string;
}

/**
 * "Add audio" for a reel or story: a file from the member's device, or a track from the
 * LOTUS library. Creators (and admins) can also add a track to the library from here.
 * The chosen audio is uploaded (device) or referenced (library) when picked.
 */
export default function AudioPicker({ value, onChange, onBusy }: { value: PickedAudio | null; onChange: (a: PickedAudio | null) => void; onBusy?: (busy: boolean) => void }) {
  const { notify, creator } = useSession();
  const [mode, setMode] = useState<'none' | 'device' | 'library'>(value ? 'library' : 'none');
  const [tracks, setTracks] = useState<AudioTrack[] | null>(null);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [libFile, setLibFile] = useState<File | null>(null);
  const deviceInput = useRef<HTMLInputElement>(null);
  const player = useRef<HTMLAudioElement>(null);
  const canAddToLibrary = Boolean(creator?.canPublish);

  useEffect(() => {
    if (mode !== 'library') return;
    const t = setTimeout(() => {
      listAudioTracks(search)
        .then(setTracks)
        .catch((e) => setError(e instanceof Error ? e.message : 'Could not load the library.'));
    }, 250);
    return () => clearTimeout(t);
  }, [mode, search]);

  useEffect(() => () => player.current?.pause(), []);

  const working = (b: boolean) => {
    setBusy(b);
    onBusy?.(b);
  };

  const fromDevice = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > AUDIO_MAX_MB * 1024 * 1024) return setError(`Audio files must be ${AUDIO_MAX_MB} MB or smaller.`);
    const long = await tooLong(file);
    if (long) return setError(long);
    setError(null);
    working(true);
    try {
      const url = await uploadAudio(file);
      onChange({ url, label: file.name.replace(/\.[a-z0-9]+$/i, '') || 'My audio' });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed.');
    } finally {
      working(false);
    }
  };

  const togglePreview = (url: string) => {
    const el = player.current;
    if (!el) return;
    if (preview === url && !el.paused) {
      el.pause();
      setPreview(null);
      return;
    }
    el.src = url;
    el.play().catch(() => undefined);
    setPreview(url);
  };

  const addToLibrary = async () => {
    if (!libFile) return setError('Choose an audio file first.');
    const long = await tooLong(libFile);
    if (long) return setError(long);
    setError(null);
    working(true);
    try {
      const t = await addAudioTrack(libFile, title, artist);
      setTracks((cur) => [t, ...(cur ?? [])]);
      onChange({ url: t.audioUrl, label: t.title });
      notify('Added to the LOTUS library.');
      setAdding(false);
      setTitle('');
      setArtist('');
      setLibFile(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add the track.');
    } finally {
      working(false);
    }
  };

  return (
    <div className={styles.picker}>
      <span className={ui.label}>Audio (optional)</span>
      {value ? (
        <div className={styles.chosen}>
          <MusicIcon aria-hidden />
          <span>{value.label}</span>
          <button type="button" className={ui.iconBtn} onClick={() => onChange(null)} aria-label="Remove audio" title="Remove audio">
            <CloseIcon />
          </button>
        </div>
      ) : (
        <div className={ui.row}>
          <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => (setMode('device'), deviceInput.current?.click())} disabled={busy}>
            <MusicIcon /> {busy && mode === 'device' ? 'Uploading…' : 'From my device'}
          </button>
          <button type="button" className={`${mode === 'library' ? ui.btnSoft : ui.btnGhost} ${ui.btnSm}`} onClick={() => setMode(mode === 'library' ? 'none' : 'library')} disabled={busy}>
            <MusicIcon /> LOTUS library
          </button>
        </div>
      )}
      <input ref={deviceInput} type="file" accept={AUDIO_ACCEPT} hidden onChange={(e) => (fromDevice(e.target.files?.[0]), (e.target.value = ''))} aria-label="Audio file" />

      {mode === 'library' && !value && (
        <div className={styles.library}>
          <label className={styles.search}>
            <SearchIcon aria-hidden />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search the LOTUS library" aria-label="Search the LOTUS library" />
          </label>
          {!tracks && !error && <p className={ui.hint}>Loading…</p>}
          {tracks?.length === 0 && <p className={ui.hint}>{search ? 'No tracks match.' : 'The library is empty so far.'}</p>}
          <ul className={styles.tracks}>
            {tracks?.map((t) => (
              <li key={t.id}>
                <button type="button" className={styles.play} onClick={() => togglePreview(t.audioUrl)} aria-label={preview === t.audioUrl ? `Stop ${t.title}` : `Listen to ${t.title}`}>
                  {preview === t.audioUrl ? '❚❚' : '▶'}
                </button>
                <span className={styles.trackText}>
                  <b>{t.title}</b>
                  <small>{[t.artist, t.uploader?.fullName && `added by ${t.uploader.fullName}`].filter(Boolean).join(' · ')}</small>
                </span>
                <button
                  type="button"
                  className={`${ui.btn} ${ui.btnSm}`}
                  onClick={async () => {
                    player.current?.pause();
                    setPreview(null);
                    const long = await tooLong(t.audioUrl);
                    if (long) return setError(long);
                    setError(null);
                    onChange({ url: t.audioUrl, label: t.title });
                  }}
                >
                  Use
                </button>
              </li>
            ))}
          </ul>
          {canAddToLibrary &&
            (adding ? (
              <div className={styles.addForm}>
                <input className={ui.input} value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} placeholder="Track name" aria-label="Track name" />
                <input className={ui.input} value={artist} maxLength={100} onChange={(e) => setArtist(e.target.value)} placeholder="Artist (optional)" aria-label="Artist" />
                <input type="file" accept={AUDIO_ACCEPT} onChange={(e) => setLibFile(e.target.files?.[0] ?? null)} aria-label="Track file" />
                <div className={ui.row}>
                  <button type="button" className={`${ui.btn} ${ui.btnSm}`} onClick={addToLibrary} disabled={busy || title.trim().length < 2 || !libFile}>
                    {busy ? 'Adding…' : 'Add to library'}
                  </button>
                  <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => setAdding(false)}>
                    Cancel
                  </button>
                </div>
                <small className={ui.hint}>Share only music you have the right to share. MP3, M4A, AAC, WAV or OGG · up to {AUDIO_MAX_MB} MB and {REEL_MAX_SECONDS} seconds.</small>
              </div>
            ) : (
              <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => setAdding(true)}>
                + Add a track to the LOTUS library
              </button>
            ))}
        </div>
      )}
      {error && (
        <p className={ui.error} role="alert">
          {error}
        </p>
      )}
      <audio ref={player} onEnded={() => setPreview(null)} hidden />
    </div>
  );
}
