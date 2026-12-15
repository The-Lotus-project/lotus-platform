import { beforeEach, describe, expect, it } from 'vitest';
import { canGoBack, parentPath, recordVisit } from '@/lib/backNav';

// Minimal sessionStorage for the node test environment.
const store = new Map<string, string>();
(globalThis as unknown as { sessionStorage: Storage }).sessionStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: () => null,
  length: 0,
};

describe('step-by-step Back', () => {
  beforeEach(() => store.clear());

  it('has nowhere to go back to on the first page', () => {
    recordVisit('/settings/profile');
    expect(canGoBack()).toBe(false);
  });

  it('steps back one page at a time and then stops', () => {
    recordVisit('/feed');
    recordVisit('/settings');
    recordVisit('/settings/reels');
    expect(canGoBack()).toBe(true);
    recordVisit('/settings'); // went back
    expect(canGoBack()).toBe(true);
    recordVisit('/feed'); // went back again
    expect(canGoBack()).toBe(false);
  });

  it('ignores a reload of the same page', () => {
    recordVisit('/reels');
    recordVisit('/reels');
    expect(canGoBack()).toBe(false);
  });

  it('opens the parent page when there is no history', () => {
    expect(parentPath('/settings/marketplace', '/feed')).toBe('/settings');
    expect(parentPath('/groups/abc', '/feed')).toBe('/groups');
    expect(parentPath('/settings', '/feed')).toBe('/feed');
    expect(parentPath('/admin/members', '/admin')).toBe('/admin');
    expect(parentPath('/admin', '/admin')).toBe('/admin');
  });
});
