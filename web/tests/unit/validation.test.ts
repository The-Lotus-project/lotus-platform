import { describe, expect, it } from 'vitest';
import { checkUpload, isSafeLink, normalizeWebsite, requireText, searchTerm, storagePath } from '@/lib/lotus/validation';
import { decodeCursor, encodeCursor, olderThan, pageOf } from '@/lib/lotus/cursor';

const UID = '3f1c7a52-8d1e-4c34-9b0a-0d7c2f9b1e11';

describe('uploads', () => {
  it('takes the extension from the content type, not the file name', () => {
    expect(checkUpload('post-images', { name: 'photo.jpg.html', type: 'image/png', size: 1000 })).toEqual({ contentType: 'image/png', ext: 'png' });
  });
  it('rejects wrong types and oversize files per bucket', () => {
    expect(() => checkUpload('post-images', { name: 'x.html', type: 'text/html', size: 10 })).toThrow(/JPG/);
    expect(() => checkUpload('post-images', { name: 'v.mp4', type: 'video/mp4', size: 10 })).toThrow();
    expect(() => checkUpload('reels', { name: 'v.mp4', type: 'video/mp4', size: 51 * 1024 * 1024 })).toThrow(/50 MB/);
    expect(() => checkUpload('avatars', { name: 'a.png', type: 'image/png', size: 6 * 1024 * 1024 })).toThrow(/5 MB/);
    expect(() => checkUpload('stories', { name: 'a.png', type: 'image/png', size: 0 })).toThrow(/empty/);
  });
  it('falls back to a known extension when the browser gives no type', () => {
    expect(checkUpload('reels', { name: 'clip.MOV', type: '', size: 10 }).contentType).toBe('video/quicktime');
  });
  it('puts files in the owner folder', () => {
    expect(storagePath(UID, 'jpg', 1700000000000, 0.5)).toMatch(new RegExp(`^${UID}/1700000000000-[a-z0-9]+\\.jpg$`));
    expect(() => storagePath('../../etc', 'jpg')).toThrow();
  });
});

describe('text and links', () => {
  it('trims and bounds text', () => {
    expect(requireText('  Hare Krishna ', 'Comment', 20)).toBe('Hare Krishna');
    expect(() => requireText('   ', 'Comment', 20)).toThrow(/cannot be empty/);
    expect(() => requireText('x'.repeat(21), 'Comment', 20)).toThrow(/at most 20/);
  });
  it('normalizes websites and refuses script links', () => {
    expect(normalizeWebsite('lotus.org')).toBe('https://lotus.org');
    expect(normalizeWebsite('')).toBe('');
    expect(() => normalizeWebsite('javascript:alert(1)')).toThrow();
  });
  it('only allows https or same-site links', () => {
    expect(isSafeLink('https://iskcon.org/events')).toBe(true);
    expect(isSafeLink('/vedic-calendar')).toBe(true);
    expect(isSafeLink('//evil.example')).toBe(false);
    expect(isSafeLink('javascript:alert(1)')).toBe(false);
    expect(isSafeLink('http://plain.example')).toBe(false);
  });
  it('strips characters that would change a PostgREST filter', () => {
    expect(searchTerm('gita),id.eq.1')).toBe('gita id.eq.1');
    expect(searchTerm('a%b*c')).toBe('a b c');
  });
});

describe('keyset cursors', () => {
  it('round-trips and builds a tie-safe filter', () => {
    const c = encodeCursor({ created_at: '2026-12-01T10:00:00.123Z', id: 'abc-123' });
    expect(decodeCursor(c)).toEqual({ at: '2026-12-01T10:00:00.123Z', id: 'abc-123' });
    expect(olderThan(decodeCursor(c)!)).toBe(
      'created_at.lt."2026-12-01T10:00:00.123Z",and(created_at.eq."2026-12-01T10:00:00.123Z",id.lt.abc-123)',
    );
  });
  it('accepts old timestamp cursors and rejects garbage', () => {
    expect(decodeCursor('2026-12-01T10:00:00Z')).toEqual({ at: '2026-12-01T10:00:00Z', id: '' });
    expect(decodeCursor('2026-12-01T10:00:00Z|1),or(x.eq.1')).toBeNull();
    expect(decodeCursor('nonsense')).toBeNull();
  });
  it('pages limit + 1 rows', () => {
    const rows = [3, 2, 1].map((n) => ({ id: String(n), created_at: `2026-12-0${n}T00:00:00Z` }));
    expect(pageOf(rows, 2)).toEqual({ rows: rows.slice(0, 2), next: '2026-12-02T00:00:00Z|2' });
    expect(pageOf(rows, 3).next).toBeNull();
  });
});

describe('audio uploads (13 Dec update)', () => {
  it('accepts common audio files up to 10 MB and names them by type', async () => {
    const { checkUpload } = await import('@/lib/lotus/validation');
    expect(checkUpload('audio', { name: 'kirtan.mp3', type: 'audio/mpeg', size: 1000 })).toEqual({ contentType: 'audio/mpeg', ext: 'mp3' });
    expect(checkUpload('audio', { name: 'bhajan.m4a', type: '', size: 1000 }).ext).toBe('m4a');
    expect(() => checkUpload('audio', { name: 'x.mp3', type: 'audio/mpeg', size: 11 * 1024 * 1024 })).toThrow(/10 MB/);
    expect(() => checkUpload('audio', { name: 'x.html', type: 'text/html', size: 10 })).toThrow();
  });
});
