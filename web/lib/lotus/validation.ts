/**
 * Shared request validation for the LOTUS data layer.
 *
 * The same limits are enforced again by the database (CHECK constraints and
 * guard triggers in supabase/migrations/20261203000000_backend_core.sql), so
 * these checks are for fast, friendly feedback; the database stays the
 * authority and never trusts the browser.
 */
import { LotusError } from './errors';
import type { ImageBucket } from './api';

export const LIMITS = {
  postText: 5000,
  postImages: 6,
  comment: 2000,
  storyCaption: 200,
  message: 4000,
  reelCaption: 300,
  bio: 500,
  fullName: 80,
  role: 80,
  presentAddress: 160,
  website: 200,
  reportDetails: 1000,
  announcementTitle: 140,
  announcementBody: 1000,
} as const;

export const POST_VISIBILITIES = ['public', 'friends', 'only_me'] as const;
export type PostVisibility = (typeof POST_VISIBILITIES)[number];

export const REPORT_REASONS = ['spam', 'harassment', 'hate', 'violence', 'nudity', 'misinformation', 'scam', 'copyright', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_TARGETS = ['post', 'comment', 'story', 'reel', 'listing', 'community_post', 'community', 'message', 'profile', 'ad'] as const;
export type ReportTarget = (typeof REPORT_TARGETS)[number];

/** What each bucket accepts. Mirrors the bucket settings in the migration. */
export const BUCKET_RULES: Record<ImageBucket | 'message-attachments' | 'audio', { maxBytes: number; types: Record<string, string> }> = {
  avatars: { maxBytes: 5 * 1024 * 1024, types: { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' } },
  covers: { maxBytes: 8 * 1024 * 1024, types: { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } },
  'post-images': { maxBytes: 8 * 1024 * 1024, types: { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' } },
  stories: { maxBytes: 8 * 1024 * 1024, types: { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' } },
  certificates: { maxBytes: 8 * 1024 * 1024, types: { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } },
  'market-images': { maxBytes: 8 * 1024 * 1024, types: { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' } },
  reels: { maxBytes: 50 * 1024 * 1024, types: { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' } },
  'message-attachments': { maxBytes: 8 * 1024 * 1024, types: { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' } },
  // Audio for reels and stories, and the LOTUS audio library (database file 13).
  audio: {
    maxBytes: 10 * 1024 * 1024,
    types: {
      'audio/mpeg': 'mp3',
      'audio/mp4': 'm4a',
      'audio/x-m4a': 'm4a',
      'audio/aac': 'aac',
      'audio/wav': 'wav',
      'audio/x-wav': 'wav',
      'audio/ogg': 'ogg',
      'audio/webm': 'webm',
    },
  },
};

const EXT_TO_TYPE: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
};

/**
 * Checks a file before upload and returns the content type and extension to
 * store it with. The extension comes from the content type, never from the
 * member's file name, so "photo.jpg.html" cannot become an HTML file.
 */
export function checkUpload(bucket: keyof typeof BUCKET_RULES, file: { name: string; type: string; size: number }): { contentType: string; ext: string } {
  const rule = BUCKET_RULES[bucket];
  let type = (file.type || '').toLowerCase();
  if (!type) {
    // Some browsers leave the type empty; fall back to a known extension only.
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    type = EXT_TO_TYPE[ext] ?? '';
  }
  const ext = rule.types[type];
  if (!ext) {
    const kinds = Object.values(rule.types).map((e) => e.toUpperCase());
    throw new LotusError('validation', `Please choose a ${[...new Set(kinds)].join(', ')} file.`);
  }
  if (file.size <= 0) throw new LotusError('validation', 'That file is empty.');
  if (file.size > rule.maxBytes) throw new LotusError('validation', `Files must be ${Math.round(rule.maxBytes / 1024 / 1024)} MB or smaller.`);
  return { contentType: type, ext };
}

/** `<owner>/<time>-<random>.<ext>`: the folder is what storage policies check. */
export function storagePath(owner: string, ext: string, now = Date.now(), rand = Math.random()): string {
  if (!/^[0-9a-f-]{36}$/i.test(owner)) throw new LotusError('unauthenticated', 'Please log in again.');
  return `${owner}/${now}-${rand.toString(36).slice(2, 10) || 'x'}.${ext}`;
}

export function requireText(value: string, label: string, max: number, min = 1): string {
  const v = (value ?? '').trim();
  if (v.length < min) throw new LotusError('validation', min === 1 ? `${label} cannot be empty.` : `${label} must be at least ${min} characters.`);
  if (v.length > max) throw new LotusError('validation', `${label} can be at most ${max.toLocaleString('en-IN')} characters.`);
  return v;
}

export function optionalText(value: string | undefined | null, label: string, max: number): string {
  const v = (value ?? '').trim();
  if (v.length > max) throw new LotusError('validation', `${label} can be at most ${max.toLocaleString('en-IN')} characters.`);
  return v;
}

/** Adds https:// when a member types "lotus.org"; rejects anything that is not a web link. */
export function normalizeWebsite(value: string): string {
  const v = (value ?? '').trim();
  if (!v) return '';
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`;
  if (!/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(withScheme) || withScheme.length > LIMITS.website)
    throw new LotusError('validation', 'Please enter a website like https://example.org.');
  return withScheme;
}

/** Links shown to members must be https, or a path on this site. Never javascript: or data:. */
export function isSafeLink(value: string): boolean {
  const v = (value ?? '').trim();
  return v === '' || /^https:\/\/[^\s/]+[^\s]*$/i.test(v) || /^\/[^/\\]/.test(v);
}

export function oneOf<T extends string>(value: string, allowed: readonly T[], label: string): T {
  if (!(allowed as readonly string[]).includes(value)) throw new LotusError('validation', `Please choose a valid ${label}.`);
  return value as T;
}

/** For PostgREST `or=(...)` filters: removes characters that would change the filter. */
export function searchTerm(value: string | undefined | null): string {
  return (value ?? '').trim().replace(/[%,()*\\"']/g, ' ').replace(/\s+/g, ' ').slice(0, 80);
}
