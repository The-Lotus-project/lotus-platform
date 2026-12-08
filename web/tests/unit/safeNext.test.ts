import { describe, expect, it } from 'vitest';
import { safeNext } from '@/lib/safeNext';

describe('safeNext', () => {
  it('keeps pages on this website', () => {
    expect(safeNext('/feed')).toBe('/feed');
    expect(safeNext('/profile/42?tab=photos#top')).toBe('/profile/42?tab=photos#top');
    expect(safeNext('/admin')).toBe('/admin');
  });

  it('falls back to the Feed when empty', () => {
    expect(safeNext(null)).toBe('/feed');
    expect(safeNext(undefined)).toBe('/feed');
    expect(safeNext('')).toBe('/feed');
  });

  it('refuses every way of pointing to another website', () => {
    for (const bad of [
      '//evil.com',
      '/\\evil.com',
      '/\\/evil.com',
      '\\\\evil.com',
      'https://evil.com',
      'http:evil.com',
      'javascript:alert(1)',
      'evil.com',
      '/\t/evil.com',
      '/\n/evil.com',
      '/%0a',
      ' /feed',
    ]) {
      const out = safeNext(bad);
      expect(out.startsWith('/') && !out.startsWith('//') && !out.includes('\\'), bad).toBe(true);
      expect(new URL(out, 'https://lotus.example').origin, bad).toBe('https://lotus.example');
    }
    expect(safeNext('/\\evil.com')).toBe('/feed');
    expect(safeNext('//evil.com')).toBe('/feed');
  });
});
