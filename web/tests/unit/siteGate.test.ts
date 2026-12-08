import { describe, expect, it } from 'vitest';
import { decide, type GateResult, type SiteGate } from '@/lib/server/siteGate';

const gate = (g: Partial<SiteGate> = {}): GateResult => ({
  state: 'ok',
  gate: { online: true, signedIn: false, isAdmin: false, role: null, suspended: false, ...g },
});
const ON = gate();
const OFF = gate({ online: false });
const OFF_MEMBER = gate({ online: false, signedIn: true });
const OFF_ADMIN = gate({ online: false, signedIn: true, isAdmin: true, role: 'admin' });
const SUSPENDED = gate({ signedIn: true, suspended: true });
const ERROR: GateResult = { state: 'error' };

const MEMBER_PAGES = ['/', '/login', '/signup', '/signup/details', '/feed', '/profile/asha', '/groups', '/vedic-calendar', '/terms', '/privacy', '/forgot-password', '/reset-password', '/settings'];

describe('Main Website Switch: OFF', () => {
  it.each(MEMBER_PAGES)('shows the maintenance page for %s to visitors and signed-in members', (path) => {
    expect(decide(path, '', false, OFF)).toEqual({ type: 'rewrite', to: '/maintenance', status: 503 });
    expect(decide(path, '', true, OFF_MEMBER)).toEqual({ type: 'rewrite', to: '/maintenance', status: 503 });
  });

  it('answers API routes with 503 JSON instead of running them', () => {
    const d = decide('/api/lotus-ai', '', true, OFF_MEMBER);
    expect(d).toMatchObject({ type: 'json', status: 503 });
    expect(decide('/api/account/delete', '', true, OFF_MEMBER)).toMatchObject({ type: 'json', status: 503 });
  });

  it('keeps the admin sign-in, email links, the cron job and the offline page itself available', () => {
    for (const p of ['/admin/login', '/auth/confirm', '/api/cron/cleanup', '/maintenance', '/admin/access-denied']) {
      expect(decide(p, '', false, OFF)).toEqual({ type: 'next' });
    }
  });

  it('lets administrators use the Admin Panel and the website', () => {
    for (const p of ['/admin', '/admin/settings', '/admin/members', '/feed', '/api/lotus-ai']) {
      expect(decide(p, '', true, OFF_ADMIN)).toEqual({ type: 'next' });
    }
  });

  it('sends a visitor who opens the Admin Panel to the admin sign-in, not the maintenance page', () => {
    expect(decide('/admin/settings', '', false, OFF)).toEqual({ type: 'redirect', to: '/admin/login?next=%2Fadmin%2Fsettings' });
  });
});

describe('Main Website Switch: ON', () => {
  it('behaves as before: public pages open, member pages need a session', () => {
    for (const p of ['/', '/login', '/signup', '/terms', '/privacy', '/forgot-password']) expect(decide(p, '', false, ON)).toEqual({ type: 'next' });
    expect(decide('/feed', '?post=1', false, ON)).toEqual({ type: 'redirect', to: '/login?next=%2Ffeed%3Fpost%3D1' });
    expect(decide('/feed', '', true, gate({ signedIn: true }))).toEqual({ type: 'next' });
  });
});

describe('Admin Panel access', () => {
  it('refuses signed-in members who are not administrators', () => {
    expect(decide('/admin', '', true, gate({ signedIn: true }))).toEqual({ type: 'rewrite', to: '/admin/access-denied', status: 403 });
    expect(decide('/admin/settings', '', true, SUSPENDED)).toEqual({ type: 'rewrite', to: '/admin/access-denied', status: 403 });
  });
  it('lets administrators in (ON or OFF)', () => {
    expect(decide('/admin', '', true, gate({ signedIn: true, isAdmin: true, role: 'super_admin' }))).toEqual({ type: 'next' });
    expect(decide('/admin', '', true, OFF_ADMIN)).toEqual({ type: 'next' });
  });
});

describe('Suspended accounts', () => {
  it('cannot use any member page or API', () => {
    expect(decide('/feed', '', true, SUSPENDED)).toEqual({ type: 'rewrite', to: '/maintenance?reason=suspended', status: 403 });
    expect(decide('/api/lotus-ai', '', true, SUSPENDED)).toMatchObject({ type: 'json', status: 403 });
  });
});

describe('When the database cannot be asked', () => {
  it('fails closed for members and keeps admin sign-in open', () => {
    expect(decide('/feed', '', true, ERROR)).toEqual({ type: 'rewrite', to: '/maintenance', status: 503 });
    expect(decide('/', '', false, ERROR)).toEqual({ type: 'rewrite', to: '/maintenance', status: 503 });
    expect(decide('/admin', '', true, ERROR)).toEqual({ type: 'rewrite', to: '/maintenance', status: 503 });
    expect(decide('/admin/login', '', false, ERROR)).toEqual({ type: 'next' });
  });
  it('behaves as before when the Admin Panel migration is not installed yet', () => {
    const legacy: GateResult = { state: 'legacy', gate: { online: true, signedIn: true, isAdmin: false, role: null, suspended: false } };
    expect(decide('/feed', '', true, legacy)).toEqual({ type: 'next' });
  });
});
