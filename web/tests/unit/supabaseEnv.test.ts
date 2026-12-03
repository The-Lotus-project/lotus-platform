import { describe, expect, it } from 'vitest';
import { cleanKey, cleanSupabaseUrl } from '@/utils/supabase/env';

describe('Supabase settings from the host', () => {
  const ok = 'https://abc.supabase.co';
  it('keeps a correct URL as it is', () => expect(cleanSupabaseUrl(ok)).toBe(ok));
  it.each([`${ok}/`, ` ${ok} `, `"${ok}"`, `${ok}/rest/v1/`, `${ok}/auth/v1`, `${ok}//`])('cleans %j', (raw) =>
    expect(cleanSupabaseUrl(raw)).toBe(ok),
  );
  it('leaves a missing value missing', () => expect(cleanSupabaseUrl(undefined)).toBeUndefined());
  it('trims keys', () => expect(cleanKey(' sb_publishable_x \n')).toBe('sb_publishable_x'));
});
