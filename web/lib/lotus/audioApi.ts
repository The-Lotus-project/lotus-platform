'use client';

/**
 * Audio for reels and stories, and the LOTUS audio library (13 Dec update, database file 13).
 * Members add audio from their own device, or pick a track from the library.
 * Approved Content Creators and LOTUS admins add tracks to the library.
 * The database checks that the audio on a reel or story is the author's own upload or a library track.
 */
import { getSupabase } from '@/lib/supabase/client';
import { LotusError, toLotusError } from './errors';
import type { ProfileSummary } from './types';
import { checkUpload, requireText, storagePath } from './validation';

type PgErr = { message: string; code?: string } | null;
const missing = (e: PgErr) =>
  !!e && (['PGRST202', 'PGRST204', 'PGRST205', '42P01', '42883', '42703'].includes(e.code ?? '') || /does not exist|schema cache|bucket not found/i.test(e.message));
const NEEDS_UPDATE = 'Audio needs the LOTUS database update of 13 December (file 13). Ask a LOTUS administrator.';

export const AUDIO_MAX_MB = 10;
export const AUDIO_ACCEPT = 'audio/mpeg,audio/mp4,audio/x-m4a,audio/aac,audio/wav,audio/x-wav,audio/ogg,audio/webm,.mp3,.m4a,.aac,.wav,.ogg';

async function uid(): Promise<string> {
  const { data } = await getSupabase().auth.getUser();
  if (!data.user) throw new LotusError('unauthenticated', 'Please sign in again.');
  return data.user.id;
}

/** Uploads an audio file from the member's device (their own folder) and returns its link. */
export async function uploadAudio(file: File): Promise<string> {
  const sb = getSupabase();
  const { contentType, ext } = checkUpload('audio', file);
  const path = storagePath(await uid(), ext);
  const { error } = await sb.storage.from('audio').upload(path, file, { cacheControl: '3600', upsert: false, contentType });
  if (error) throw missing(error) ? new LotusError('not_configured', NEEDS_UPDATE) : toLotusError(error, 'Uploads');
  return sb.storage.from('audio').getPublicUrl(path).data.publicUrl;
}

export interface AudioTrack {
  id: string;
  title: string;
  artist: string;
  audioUrl: string;
  uploaderId: string;
  uploader: ProfileSummary | null;
  createdAt: string;
}

/** The LOTUS audio library, newest first. [] before database file 13. */
export async function listAudioTracks(search = ''): Promise<AudioTrack[]> {
  const sb = getSupabase();
  let q = sb.from('audio_tracks').select('*').order('created_at', { ascending: false }).limit(200);
  const s = search.trim().replace(/[\\%_,()]/g, '');
  if (s) q = q.or(`title.ilike.%${s}%,artist.ilike.%${s}%`);
  const res = await q;
  if (res.error) {
    if (missing(res.error)) return [];
    throw toLotusError(res.error, 'Audio library');
  }
  const rows = res.data as { id: string; title: string; artist: string; audio_url: string; uploader_id: string; created_at: string }[];
  const ids = [...new Set(rows.map((r) => r.uploader_id))];
  const people = ids.length
    ? ((await sb.from('profiles').select('id, username, full_name, avatar_url, is_verified').in('id', ids)).data ?? [])
    : [];
  const map = new Map(
    (people as { id: string; username: string; full_name: string; avatar_url: string | null; is_verified: boolean }[]).map((p) => [
      p.id,
      { id: p.id, username: p.username, fullName: p.full_name || p.username, avatarUrl: p.avatar_url, isVerified: Boolean(p.is_verified) },
    ]),
  );
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    artist: r.artist,
    audioUrl: r.audio_url,
    uploaderId: r.uploader_id,
    uploader: map.get(r.uploader_id) ?? null,
    createdAt: r.created_at,
  }));
}

/** Adds a track to the library (approved Content Creators and LOTUS admins). */
export async function addAudioTrack(file: File, title: string, artist: string): Promise<AudioTrack> {
  const name = requireText(title, 'Track name', 100, 2);
  const by = (artist ?? '').trim().slice(0, 100);
  const url = await uploadAudio(file);
  const me = await uid();
  const res = await getSupabase().from('audio_tracks').insert({ uploader_id: me, title: name, artist: by, audio_url: url }).select('*').single();
  if (res.error) {
    if (/row-level security/i.test(res.error.message)) throw new LotusError('forbidden', 'Only Content Creators and LOTUS admins can add music to the library.');
    throw missing(res.error) ? new LotusError('not_configured', NEEDS_UPDATE) : toLotusError(res.error, 'Audio library');
  }
  const r = res.data as { id: string; created_at: string };
  return { id: r.id, title: name, artist: by, audioUrl: url, uploaderId: me, uploader: null, createdAt: r.created_at };
}

/** Removes a library track (its uploader or a LOTUS admin). Reels and stories that already use it keep their audio. */
export async function deleteAudioTrack(id: string): Promise<void> {
  const res = await getSupabase().from('audio_tracks').delete().eq('id', id).select('id');
  if (res.error) throw toLotusError(res.error, 'Audio library');
  if (!res.data?.length) throw new LotusError('forbidden', 'You can only remove tracks you added.');
}
