/**
 * Admin Panel sections (file 9, 20261210000000_admin_sections.sql): Admin Profile, Dashboard and
 * Reports figures, Database & Backup, Security & Access, Support, and the maintenance message.
 * Every case runs as a real database role, like requests from the browser.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { code, createDb, PG_URL, type Db } from './harness';

const run = PG_URL ? describe : describe.skip;

run.each(['production', 'existing', 'fresh'] as const)('LOTUS Admin Panel sections (database, %s project)', (setup) => {
  let db: Db;
  let superAdmin: string;
  let admin: string;
  let member: string;

  beforeAll(async () => {
    db = await createDb('sections', setup);
    superAdmin = await db.member('ssuper');
    admin = await db.member('sadmin');
    member = await db.member('smember');
    await db.admin(`insert into admin_users (user_id, role) values ($1, 'super_admin'), ($2, 'admin')`, [superAdmin, admin]);
  });

  afterAll(async () => {
    await db?.close();
  });

  describe('Admin Profile', () => {
    it('an admin reads only their own account; members cannot', async () => {
      const r = await db.as(admin, `select public.my_admin_account() as a`);
      expect(r.rows[0].a.userId).toBe(admin);
      expect(r.rows[0].a.role).toBe('admin');
      expect(r.rows[0].a.mfaEnabled).toBe(false);
      expect(await code(db.as(member, `select public.my_admin_account()`))).toBe('42501');
      expect(await code(db.as(null, `select public.my_admin_account()`))).not.toBe('ok');
    });

    it('shows own sessions and two-factor status', async () => {
      await db.admin(`insert into auth.sessions (user_id, user_agent, ip) values ($1, 'Firefox', '10.0.0.1')`, [admin]);
      await db.admin(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [admin]);
      const a = (await db.as(admin, `select public.my_admin_account() as a`)).rows[0].a;
      expect(a.sessions).toHaveLength(1);
      expect(a.sessions[0].userAgent).toBe('Firefox');
      expect(a.mfaEnabled).toBe(true);
    });

    it('edits own designation, phone, address and known preferences, never the role', async () => {
      expect(
        await code(
          db.as(admin, `select public.update_my_admin_profile('Community Manager', '+91 98765 43210', 'Mayapur', '{"securityAlerts": true, "role": "super_admin", "dashboardStart": "members"}')`),
        ),
      ).toBe('ok');
      const row = (await db.admin(`select role, designation, phone, address, prefs from admin_users where user_id = $1`, [admin])).rows[0];
      expect(row.role).toBe('admin');
      expect(row.designation).toBe('Community Manager');
      expect(row.prefs).toEqual({ securityAlerts: true, dashboardStart: 'members' });
      expect(await code(db.as(admin, `select public.update_my_admin_profile(null, 'call me', null, '{}')`))).toBe('22023');
      expect(await code(db.as(member, `select public.update_my_admin_profile('x', '', '', '{}')`))).toBe('42501');
      // Direct writes to admin_users stay closed (no update rule: nothing changes).
      await code(db.as(admin, `update admin_users set role = 'super_admin' where user_id = $1`, [admin]));
      const after = await db.admin(`select role from admin_users where user_id = $1`, [admin]);
      expect(after.rows[0].role).toBe('admin');
    });
  });

  describe('Dashboard and Reports', () => {
    it('counts real records', async () => {
      await db.admin(`insert into posts (author_id, content) values ($1, 'Hare Krishna')`, [member]);
      const parent = (await db.as(admin, `insert into communities (name) values ('LOTUS Network') returning id`)).rows[0].id;
      await db.as(admin, `insert into communities (name, parent_id) values ('Education Community', $1)`, [parent]);
      const o = (await db.as(admin, `select public.admin_overview() as o`)).rows[0].o;
      expect(o.totalMembers).toBe(3);
      expect(o.newMembers7d).toBe(3);
      expect(o.totalPosts).toBe(1);
      expect(o.totalCommunities).toBe(2);
      expect(o.superCommunities).toBe(1);
      expect(o.websiteOnline).toBe(true);
      expect(Number(o.databaseBytes)).toBeGreaterThan(0);
      expect(await code(db.as(member, `select public.admin_overview()`))).toBe('42501');
    });

    it('gives one row per day', async () => {
      const r = await db.as(admin, `select * from public.admin_growth(7)`);
      expect(r.rowCount).toBe(7);
      const today = r.rows[r.rows.length - 1];
      expect(Number(today.new_members)).toBe(3);
      expect(Number(today.posts)).toBe(1);
      expect((await db.as(admin, `select * from public.admin_growth(5000)`)).rowCount).toBe(365);
      expect(await code(db.as(member, `select * from public.admin_growth(7)`))).toBe('42501');
    });
  });

  describe('Database & Backup', () => {
    it('lists tables with exact row counts, admins only', async () => {
      const s = (await db.as(admin, `select public.admin_database_status() as s`)).rows[0].s;
      const profiles = s.tables.find((t: { name: string }) => t.name === 'profiles');
      expect(profiles.rows).toBe(3);
      expect(s.authUsers).toBe(3);
      expect(await code(db.as(member, `select public.admin_database_status()`))).toBe('42501');
    });

    it('only a Super Admin records a backup, and it is audited', async () => {
      expect(await code(db.as(admin, `select public.admin_record_backup('LOTUS_FULL_BACKUP_x.zip', now(), 'complete', '')`))).toBe('42501');
      expect(await code(db.as(superAdmin, `select public.admin_record_backup('LOTUS_FULL_BACKUP_x.zip', now() + interval '1 day', 'complete', '')`))).toBe('22023');
      expect(await code(db.as(superAdmin, `select public.admin_record_backup('LOTUS_FULL_BACKUP_x.zip', now(), 'excellent', '')`))).toBe('23514');
      expect(await code(db.as(superAdmin, `select public.admin_record_backup('LOTUS_FULL_BACKUP_x.zip', now() - interval '1 hour', 'complete', 'restore 254/254')`))).toBe('ok');
      expect((await db.as(admin, `select * from admin_backup_log`)).rowCount).toBe(1);
      expect((await db.as(member, `select * from admin_backup_log`)).rowCount).toBe(0);
      expect(await code(db.as(superAdmin, `insert into admin_backup_log (backup_name, backup_at, result) values ('fake', now(), 'complete')`))).toBe('42501');
      expect((await db.admin(`select 1 from admin_audit_log where action = 'backup.record'`)).rowCount).toBe(1);
    });
  });

  describe('Security & Access', () => {
    it('lists administrators with two-factor and session counts', async () => {
      const s = (await db.as(admin, `select public.admin_security_overview() as s`)).rows[0].s;
      expect(s.admins).toHaveLength(2);
      expect(s.admins[0].role).toBe('super_admin');
      const me = s.admins.find((a: { userId: string }) => a.userId === admin);
      expect(me.mfaEnabled).toBe(true);
      expect(me.openSessions).toBe(1);
      expect(await code(db.as(member, `select public.admin_security_overview()`))).toBe('42501');
    });
  });

  describe('Support & Communication', () => {
    it('admins change a support request status; members cannot', async () => {
      const id = (await db.as(member, `insert into feedback (user_id, category, message) values ($1, 'problem', 'The reels page is slow') returning id`, [member])).rows[0].id;
      expect((await db.admin(`select status from feedback where id = $1`, [id])).rows[0].status).toBe('new');
      expect(await code(db.as(member, `select public.admin_set_feedback_status($1, 'resolved')`, [id]))).toBe('42501');
      expect(await code(db.as(admin, `select public.admin_set_feedback_status($1, 'done')`, [id]))).toBe('22023');
      expect(await code(db.as(admin, `select public.admin_set_feedback_status($1, 'resolved')`, [id]))).toBe('ok');
      expect((await db.admin(`select status from feedback where id = $1`, [id])).rows[0].status).toBe('resolved');
    });

    it('a member-wide notice reaches every active member, max 3 a day', async () => {
      expect(await code(db.as(member, `select public.admin_broadcast('Hello everyone')`))).toBe('42501');
      expect(await code(db.as(admin, `select public.admin_broadcast('Hi', null)`))).toBe('22023');
      expect(await code(db.as(admin, `select public.admin_broadcast('Hello', 'https://evil.example')`))).toBe('22023');
      const n = (await db.as(admin, `select public.admin_broadcast('Gaura Purnima festival this Sunday', '/vedic-calendar') as n`)).rows[0].n;
      expect(Number(n)).toBe(3);
      expect((await db.as(member, `select text, link from notifications where type = 'system'`)).rows[0]).toEqual({
        text: 'Gaura Purnima festival this Sunday',
        link: '/vedic-calendar',
      });
      await db.as(admin, `select public.admin_broadcast('Notice two')`);
      await db.as(admin, `select public.admin_broadcast('Notice three')`);
      expect(await code(db.as(admin, `select public.admin_broadcast('Notice four')`))).toBe('PT429');
    });
  });

  describe('Maintenance message', () => {
    it('only a Super Admin sets it; everyone can read only the notice', async () => {
      expect(await code(db.as(admin, `select public.admin_set_maintenance_notice('Back soon', null)`))).toBe('42501');
      expect(await code(db.as(superAdmin, `select public.admin_set_maintenance_notice('Upgrading the Reels page. Back soon.', '2026-12-11T10:00:00Z')`))).toBe('ok');
      const visitor = (await db.as(null, `select public.lotus_maintenance_notice() as n`)).rows[0].n;
      expect(visitor).toEqual({ message: 'Upgrading the Reels page. Back soon.', expectedBack: '2026-12-11T10:00:00Z' });
      expect(await code(db.as(superAdmin, `select public.admin_set_maintenance_notice(repeat('x', 401), null)`))).toBe('22023');
      await db.as(superAdmin, `select public.admin_set_maintenance_notice('', null)`);
      expect((await db.as(null, `select public.lotus_maintenance_notice() as n`)).rows[0].n).toEqual({ message: '', expectedBack: '' });
    });
  });
});
