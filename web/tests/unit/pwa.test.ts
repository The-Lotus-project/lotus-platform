import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from '@/app/manifest';
import { isAlwaysOpen } from '@/lib/server/siteGate';

const pub = (p: string) => join(__dirname, '../../public', p);

/** Width and height from a PNG file header. */
function pngSize(file: string): [number, number] {
  const b = readFileSync(file);
  expect(b.subarray(1, 4).toString()).toBe('PNG');
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

describe('installable LOTUS (PWA)', () => {
  const m = manifest();

  it('names the app LOTUS and opens it as its own window', () => {
    expect(m.name).toBe('LOTUS');
    expect(m.short_name).toBe('LOTUS');
    expect(m.display).toBe('standalone');
    expect(m.start_url).toBe('/feed');
    expect(m.scope).toBe('/');
    expect(m.id).toBe('/');
    expect(m.theme_color).toBe('#F47B20');
    expect(m.prefer_related_applications).toBe(false);
  });

  it('has 192 and 512 icons, normal and maskable, with matching files', () => {
    const icons = m.icons ?? [];
    for (const purpose of ['any', 'maskable']) {
      for (const size of [192, 512]) {
        const icon = icons.find((i) => i.purpose === purpose && i.sizes === `${size}x${size}`);
        expect(icon, `${purpose} ${size}`).toBeTruthy();
        expect(pngSize(pub(icon!.src))).toEqual([size, size]);
      }
    }
    expect(pngSize(pub('icons/apple-touch-icon.png'))).toEqual([180, 180]);
  });

  it('serves the service worker, offline page and manifest even when the website is switched off', () => {
    for (const p of ['/sw.js', '/offline.html', '/manifest.webmanifest']) expect(isAlwaysOpen(p), p).toBe(true);
  });

  it('service worker never handles sign-in, admin, API or other websites', () => {
    const sw = readFileSync(pub('sw.js'), 'utf8');
    for (const p of ["'/api/'", "'/auth'", "'/admin'", "'/login'", "'/signup'", "'/forgot-password'", "'/reset-password'"]) expect(sw).toContain(p);
    expect(sw).toContain('url.origin !== self.location.origin');
    expect(sw).toContain("request.method !== 'GET'");
  });
});
