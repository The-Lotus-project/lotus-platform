/**
 * Admin Panel, Main Website Switch, suspension and admin-role tests.
 * Every case runs as a real database role (signed-in member, admin, Super Admin or visitor),
 * exactly like requests from the browser through the Supabase Data API.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { code, createDb, PG_URL, type Db } from './harness';

const run = PG_URL ? describe : describe.skip;

run.each(['production', 'existing', 'fresh'] as const)('LOTUS admin panel (database, %s project)', (setup) => {
  let db: Db;
  let superAdmin: string;
  let admin: string;
  let creator: string; // approved creator
  let member: string;
  let other: string;

  const gate = async (uid: string | null) => (await db.as(uid, `select public.lotus_site_gate() as g`)).rows[0].g as Record<string, unknown>;
  const setOnline = (uid: string | null, on: boolean) => db.as(uid, `select public.set_website_online($1)`, [on]);
  const online = async () => (await db.admin(`select public.lotus_website_online() as v`)).rows[0].v as boolean;

  beforeAll(async () => {
    db = await createDb('admin', setup);
    superAdmin = await db.member('sadmin');
    admin = await db.member('radmin');
    creator = await db.member('creator');
    member = await db.member('member');
    other = await db.member('other');
    // Set up in the SQL editor (no session), exactly like MAKE_ME_ADMIN / MAKE_SUPER_ADMIN.
    await db.admin(`insert into admin_users (user_id) values ($1), ($2)`, [superAdmin, admin]);
    await db.admin(`update admin_users set role = 'super_admin' where user_id = $1`, [superAdmin]);
    await db.admin(
      `insert into creator_applications (user_id, country, state_city, spiritual_interests, content_categories, content_sources, declarations_accepted, accuracy_confirmed)
       values ($1, 'India', 'Mayapur', '{Bhakti Yoga}', '{Articles}', '{Original Content}', true, true)`,
      [creator],
    );
    await db.admin(`update creator_applications set status = 'approved' where user_id = $1`, [creator]);
    await db.admin(`update auth.users set last_sign_in_at = now() - interval '2 days' where id in ($1, $2)`, [creator, member]);
    await db.admin(`update auth.users set last_sign_in_at = now() - interval '90 days' where id = $1`, [other]);
  });

  afterAll(async () => {
    await db?.close();
  });

  it('keeps existing administrators as Admin and promotes nobody', async () => {
    const roles = await db.admin(`select role, count(*)::int as n from admin_users group by role order by role`);
    expect(roles.rows).toEqual([
      { role: 'admin', n: 1 },
      { role: 'super_admin', n: 1 },
    ]);
    // The column default is plain admin.
    const d = await db.admin(`select column_default from information_schema.columns where table_name = 'admin_users' and column_name = 'role'`);
    expect(d.rows[0].column_default).toContain('admin');
  });

  it('starts with the website ON', async () => {
    expect(await online()).toBe(true);
    expect(await gate(null)).toMatchObject({ online: true, signedIn: false, isAdmin: false, suspended: false });
    expect(await gate(member)).toMatchObject({ online: true, signedIn: true, isAdmin: false, suspended: false, role: null });
    expect(await gate(admin)).toMatchObject({ isAdmin: true, role: 'admin' });
    expect(await gate(superAdmin)).toMatchObject({ isAdmin: true, role: 'super_admin' });
  });

  describe('Main Website Switch', () => {
    it('cannot be changed by visitors, members, creators or ordinary admins', async () => {
      expect(await code(setOnline(null, false))).toBe('42501');
      expect(await code(setOnline(member, false))).toBe('42501');
      expect(await code(setOnline(creator, false))).toBe('42501');
      expect(await code(setOnline(admin, false))).toBe('42501');
      // Writing the setting directly is refused too.
      expect(await code(db.as(member, `update app_settings set value = 'false' where key = 'website_online'`))).not.toBe('ok');
      expect(await code(db.as(admin, `insert into app_settings (key, value) values ('website_online', 'false') on conflict (key) do update set value = 'false'`))).toBe('42501');
      expect(await code(db.as(admin, `update app_settings set value = 'false' where key = 'website_online'`))).not.toBe('ok');
      expect(await online()).toBe(true);
    });

    it('OFF blocks every member read and write, including existing sessions, and keeps admins working', async () => {
      // Data a member could see while ON.
      const postId = (await db.as(creator, `insert into posts (author_id, content) values ($1, 'Hare Krishna') returning id`, [creator])).rows[0].id;
      expect((await db.as(member, `select id from posts where id = $1`, [postId])).rowCount).toBe(1);

      const res = await setOnline(superAdmin, false);
      expect(res.rows[0].set_website_online).toMatchObject({ online: false, canChange: true });
      expect(await gate(member)).toMatchObject({ online: false });

      // Same member session, website OFF: nothing to read, nothing to write.
      expect((await db.as(member, `select id from posts`)).rowCount).toBe(0);
      expect((await db.as(member, `select id from profiles`)).rowCount).toBe(0);
      expect((await db.as(member, `select id from notifications`)).rowCount).toBe(0);
      expect(await code(db.as(creator, `insert into posts (author_id, content) values ($1, 'while off')`, [creator]))).toBe('42501');
      expect(await code(db.as(member, `update profiles set bio = 'x' where id = $1`, [member]))).toBe('ok');
      expect((await db.as(member, `update profiles set bio = 'x' where id = $1`, [member])).rowCount).toBe(0);
      expect(await code(db.as(member, `insert into feedback (user_id, category, message) values ($1, 'idea', 'hello there')`, [member]))).toBe('42501');
      expect(await code(db.as(member, `select public.start_direct_conversation($1)`, [other]))).toBe('42501');
      expect((await db.as(member, `select public.messenger_unread_count() as n`)).rows[0].n).toBe(0);
      expect(await code(db.as(member, `insert into storage.objects (bucket_id, name) values ('avatars', $1)`, [`${member}/a.png`]))).toBe('42501');

      // Admins still work.
      expect((await db.as(admin, `select id from posts where id = $1`, [postId])).rowCount).toBe(1);
      expect((await db.as(superAdmin, `select count(*)::int as n from profiles`)).rows[0].n).toBeGreaterThanOrEqual(5);
      expect((await db.as(admin, `select public.admin_dashboard_stats() as s`)).rows[0].s).toMatchObject({ websiteOnline: false });

      // Nothing was deleted while OFF.
      expect((await db.admin(`select count(*)::int as n from posts where id = $1`, [postId])).rows[0].n).toBe(1);

      // Switching ON restores access without anything else.
      await setOnline(superAdmin, true);
      expect((await db.as(member, `select id from posts where id = $1`, [postId])).rowCount).toBe(1);
      expect(await code(db.as(creator, `insert into posts (author_id, content) values ($1, 'back on')`, [creator]))).toBe('ok');
    });

    it('records each ON/OFF change in the audit log, visible to admins only', async () => {
      const log = await db.as(admin, `select action, actor_id from admin_audit_log where target_type = 'website' order by id`);
      expect(log.rows.map((r) => r.action)).toEqual(['website.offline', 'website.online']);
      expect(log.rows.every((r) => r.actor_id === superAdmin)).toBe(true);
      expect((await db.as(member, `select id from admin_audit_log`)).rowCount).toBe(0);
      // Setting the same state again writes no new entry.
      await setOnline(superAdmin, true);
      expect((await db.as(admin, `select id from admin_audit_log where target_type = 'website'`)).rowCount).toBe(2);
    });

    it('shows its status to admins only', async () => {
      expect(await code(db.as(member, `select public.admin_website_status()`))).toBe('42501');
      const s = (await db.as(admin, `select public.admin_website_status() as s`)).rows[0].s;
      expect(s).toMatchObject({ online: true, canChange: false });
      expect(s.changedBy).toMatchObject({ id: superAdmin });
    });

    it('treats a missing setting as ON (never locks the website by accident)', async () => {
      await db.admin(`delete from app_settings where key = 'website_online'`);
      expect(await online()).toBe(true);
      expect((await db.as(member, `select id from profiles where id = $1`, [member])).rowCount).toBe(1);
      await db.admin(`insert into app_settings (key, value) values ('website_online', 'true')`);
    });
  });

  describe('Suspension', () => {
    it('members, creators and visitors cannot suspend anyone', async () => {
      expect(await code(db.as(member, `select public.set_member_suspended($1, true, 'spam')`, [other]))).toBe('42501');
      expect(await code(db.as(creator, `select public.set_member_suspended($1, true, 'spam')`, [other]))).toBe('42501');
      expect(await code(db.as(null, `select public.set_member_suspended($1, true, 'spam')`, [other]))).toBe('42501');
      expect(await code(db.as(member, `insert into member_suspensions (user_id, reason) values ($1, 'x')`, [other]))).toBe('42501');
      expect((await db.as(member, `select * from member_suspensions`)).rowCount).toBe(0);
    });

    it('an admin suspends a member: the account loses access, keeps its data, and can be reactivated', async () => {
      const before = (await db.admin(`select count(*)::int as n from posts where author_id = $1`, [creator])).rows[0].n;
      expect(await code(db.as(admin, `select public.set_member_suspended($1, true, '')`, [creator]))).toBe('22023');
      await db.as(admin, `select public.set_member_suspended($1, true, 'Repeated spam')`, [creator]);

      expect(await gate(creator)).toMatchObject({ suspended: true });
      expect((await db.as(creator, `select id from posts`)).rowCount).toBe(0);
      expect(await code(db.as(creator, `insert into posts (author_id, content) values ($1, 'x')`, [creator]))).toBe('42501');
      // Other members are unaffected.
      expect((await db.as(member, `select id from posts where author_id = $1`, [creator])).rowCount).toBe(before);
      // Admins see the suspension and the reason.
      const row = (await db.as(admin, `select * from admin_member_status(array[$1]::uuid[])`, [creator])).rows[0];
      expect(row).toMatchObject({ suspended: true, suspended_reason: 'Repeated spam' });
      // No data was removed.
      expect((await db.admin(`select count(*)::int as n from posts where author_id = $1`, [creator])).rows[0].n).toBe(before);

      await db.as(admin, `select public.set_member_suspended($1, false)`, [creator]);
      expect(await gate(creator)).toMatchObject({ suspended: false });
      expect(await code(db.as(creator, `insert into posts (author_id, content) values ($1, 'back')`, [creator]))).toBe('ok');

      const log = await db.as(admin, `select action from admin_audit_log where target_type = 'member' and target_id = $1 order by id`, [creator]);
      expect(log.rows.map((r) => r.action)).toEqual(['member.suspend', 'member.reactivate']);
    });

    it('nobody can suspend themselves or an administrator', async () => {
      expect(await code(db.as(admin, `select public.set_member_suspended($1, true, 'x')`, [admin]))).toBe('42501');
      expect(await code(db.as(admin, `select public.set_member_suspended($1, true, 'x')`, [superAdmin]))).toBe('42501');
      expect(await code(db.as(superAdmin, `select public.set_member_suspended($1, true, 'x')`, [admin]))).toBe('42501');
    });
  });

  describe('Admin roles', () => {
    it('members, creators and ordinary admins cannot grant or change roles (no self-promotion)', async () => {
      expect(await code(db.as(member, `select public.set_admin_role($1, 'super_admin')`, [member]))).toBe('42501');
      expect(await code(db.as(member, `insert into admin_users (user_id) values ($1)`, [member]))).toBe('42501');
      expect(await code(db.as(admin, `select public.set_admin_role($1, 'super_admin')`, [admin]))).toBe('42501');
      expect(await code(db.as(admin, `select public.set_admin_role($1, 'admin')`, [member]))).toBe('42501');
      expect((await db.as(admin, `update admin_users set role = 'super_admin' where user_id = $1`, [admin])).rowCount).toBe(0);
      expect(await code(db.as(admin, `insert into admin_users (user_id, role) values ($1, 'admin')`, [member]))).toBe('42501');
      expect((await db.admin(`select role from admin_users where user_id = $1`, [admin])).rows[0].role).toBe('admin');
    });

    it('a Super Admin grants, changes and removes roles, and every change is audited', async () => {
      await db.as(superAdmin, `select public.set_admin_role($1, 'admin')`, [member]);
      expect(await gate(member)).toMatchObject({ isAdmin: true, role: 'admin' });
      await db.as(superAdmin, `select public.set_admin_role($1, 'super_admin')`, [member]);
      expect(await gate(member)).toMatchObject({ role: 'super_admin' });
      await db.as(superAdmin, `select public.set_admin_role($1, 'none')`, [member]);
      expect(await gate(member)).toMatchObject({ isAdmin: false, role: null });
      const log = await db.as(admin, `select details from admin_audit_log where action = 'admin.set_role' and target_id = $1 order by id`, [member]);
      expect(log.rows.map((r) => `${r.details.from}>${r.details.to}`)).toEqual(['none>admin', 'admin>super_admin', 'super_admin>none']);
    });

    it('a Super Admin cannot change their own role, and the last Super Admin cannot be removed', async () => {
      expect(await code(db.as(superAdmin, `select public.set_admin_role($1, 'none')`, [superAdmin]))).toBe('42501');
      // Make a second Super Admin, who removes the first; then the last one is protected.
      await db.as(superAdmin, `select public.set_admin_role($1, 'super_admin')`, [admin]);
      await db.as(admin, `select public.set_admin_role($1, 'admin')`, [superAdmin]);
      expect(await code(db.as(superAdmin, `select public.set_admin_role($1, 'none')`, [admin]))).toBe('42501');
      // Restore the starting roles (done in the SQL editor, like the first Super Admin).
      await db.admin(`update admin_users set role = 'super_admin' where user_id = $1`, [superAdmin]);
      await db.as(superAdmin, `select public.set_admin_role($1, 'admin')`, [admin]);
      expect((await db.admin(`select count(*)::int as n from admin_users where role = 'super_admin'`)).rows[0].n).toBe(1);
    });

    it('a suspended account cannot be given an admin role', async () => {
      await db.as(admin, `select public.set_member_suspended($1, true, 'Spam')`, [other]);
      expect(await code(db.as(superAdmin, `select public.set_admin_role($1, 'admin')`, [other]))).toBe('42501');
      await db.as(admin, `select public.set_member_suspended($1, false)`, [other]);
    });
  });

  describe('Dashboard and members list', () => {
    it('shows real counts to admins only', async () => {
      expect(await code(db.as(member, `select public.admin_dashboard_stats()`))).toBe('42501');
      expect(await code(db.as(null, `select public.admin_dashboard_stats()`))).toBe('42501');
      const s = (await db.as(admin, `select public.admin_dashboard_stats() as s`)).rows[0].s;
      const profiles = (await db.admin(`select count(*)::int as n from profiles`)).rows[0].n;
      const published = (await db.admin(`select count(*)::int as n from posts where hidden_at is null`)).rows[0].n;
      expect(s.totalMembers).toBe(profiles);
      expect(s.publishedPosts).toBe(published);
      // creator and member signed in 2 days ago; other 90 days ago; admins never.
      expect(s.activeMembers).toBe(2);
      expect(s.websiteOnline).toBe(true);
      expect(typeof s.pendingApplications).toBe('number');
    });

    it('lists account status, admin role and last sign-in to admins only', async () => {
      expect(await code(db.as(member, `select * from admin_member_status(array[$1]::uuid[])`, [member]))).toBe('42501');
      const ids = (await db.as(admin, `select id from admin_list_members('', 100, 0)`)).rows.map((r) => r.id);
      expect(ids).toContain(member);
      const rows = (await db.as(admin, `select id, admin_role, suspended, last_sign_in_at from admin_member_status($1::uuid[])`, [ids])).rows;
      const byId = new Map(rows.map((r) => [r.id, r]));
      expect(byId.get(superAdmin)).toMatchObject({ admin_role: 'super_admin', suspended: false });
      expect(byId.get(admin)).toMatchObject({ admin_role: 'admin' });
      expect(byId.get(member)).toMatchObject({ admin_role: null, suspended: false });
      expect(byId.get(member)?.last_sign_in_at).toBeTruthy();
    });
  });
});
