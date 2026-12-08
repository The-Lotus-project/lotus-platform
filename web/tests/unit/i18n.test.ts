import { describe, expect, it } from 'vitest';
import { LANGUAGES, translate } from '@/lib/i18n';
import { bn } from '@/lib/i18n/bn';
import { hi } from '@/lib/i18n/hi';
import { MARITAL_STATUSES, MAX_ROLES, PROFILE_ROLES, parseRoles } from '@/lib/lotus/types';

describe('language setting', () => {
  it('offers English, Hindi and Bengali', () => {
    expect(LANGUAGES.map((l) => l.code)).toEqual(['en', 'hi', 'bn']);
  });

  it('has the same keys in Hindi and Bengali, none empty', () => {
    expect(Object.keys(hi).sort()).toEqual(Object.keys(bn).sort());
    for (const d of [hi, bn]) for (const [k, v] of Object.entries(d)) expect(v.trim(), k).not.toBe('');
  });

  it('translates menus, the logout confirmation and the 25 roles', () => {
    expect(translate('hi', 'Settings')).toBe('सेटिंग्स');
    expect(translate('bn', 'Settings')).toBe('সেটিংস');
    for (const k of ['Log Out?', 'Are you sure you want to log out of your LOTUS account?', 'Cancel', 'Log Out', 'Feeds', 'Communities', 'Reels', 'Marketplace']) {
      expect(hi[k], k).toBeTruthy();
      expect(bn[k], k).toBeTruthy();
    }
    for (const r of [...PROFILE_ROLES, ...MARITAL_STATUSES]) {
      expect(hi[r], r).toBeTruthy();
      expect(bn[r], r).toBeTruthy();
    }
  });

  it('keeps English as is and falls back to English for unknown text', () => {
    expect(translate('en', 'Settings')).toBe('Settings');
    expect(translate('hi', 'Hare Krishna from a member post')).toBe('Hare Krishna from a member post');
  });
});

describe('profile roles', () => {
  it('lists the 25 roles from the brief', () => {
    expect(PROFILE_ROLES).toHaveLength(25);
    expect(PROFILE_ROLES).toContain('Vanaprasthi (Retired)');
    expect(PROFILE_ROLES).toContain('Artist & Creator');
    expect(MAX_ROLES).toBe(3);
  });

  it('parses the stored role text', () => {
    expect(parseRoles('Devotee, Student')).toEqual(['Devotee', 'Student']);
    expect(parseRoles('')).toEqual([]);
  });
});
