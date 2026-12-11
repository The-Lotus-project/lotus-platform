import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { TERMS, TERMS_META } from '@/content/terms';
import { TERMS_DETAILS } from '@/content/termsContact';

const texts = TERMS.flatMap((b) => ('text' in b ? [b.text] : b.items));

describe('Terms dates and contact details', () => {
  it('uses the agreed effective date and the confirmed contact details', () => {
    expect(TERMS_DETAILS.effectiveDate).toBe('November 28, 2026');
    expect(TERMS_DETAILS.supportEmail).toBe('lotuscommunity.support@gmail.com');
    expect(TERMS_DETAILS.privacyEmail).toBe('lotuscommunity.support@gmail.com');
    expect(TERMS_DETAILS.websiteUrl).toBe('https://lotus-platform-five.vercel.app');
  });

  it('the sign-up Terms window reads every value from termsContact.ts', () => {
    expect(TERMS_META.effectiveDate).toBe(TERMS_DETAILS.effectiveDate);
    expect(TERMS_META.lastUpdated).toBe(TERMS_DETAILS.lastUpdated);
    expect(texts).toContain(`Official Email: ${TERMS_DETAILS.supportEmail}`);
    expect(texts).toContain(`Privacy Contact: ${TERMS_DETAILS.privacyEmail}`);
    expect(texts).toContain(`Website: ${TERMS_DETAILS.websiteUrl}`);
  });

  it('no old placeholders or hard-coded dates are left in either Terms page', () => {
    const root = path.resolve(__dirname, '../..');
    for (const f of ['content/terms.ts', 'app/terms/page.tsx']) {
      const src = readFileSync(path.join(root, f), 'utf8');
      expect(src).not.toMatch(/\[Insert|\[TO BE UPDATED\]|November 28, 2026/);
    }
  });
});
