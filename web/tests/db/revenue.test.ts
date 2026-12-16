/**
 * Revenue & Monetization (file 11, 20261212000000_revenue.sql).
 * Every case runs as a real database role, like requests from the browser.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { code, createDb, PG_URL, type Db } from './harness';

const run = PG_URL ? describe : describe.skip;

run.each(['production', 'existing', 'fresh'] as const)('LOTUS revenue (database, %s project)', (setup) => {
  let db: Db;
  let superAdmin: string;
  let finance: string;
  let viewer: string;
  let admin: string;
  let member: string;

  const entry = async (uid: string, kind: string, category: string, amount: number, date = '2026-12-01') =>
    (await db.as(uid, `insert into finance_entries (kind, category, amount_inr, entry_date, description) values ($1, $2, $3, $4, 'test entry') returning id`,
      [kind, category, amount, date])).rows[0].id as string;

  beforeAll(async () => {
    db = await createDb('revenue', setup);
    superAdmin = await db.member('rsuper');
    finance = await db.member('rfinance');
    viewer = await db.member('rviewer');
    admin = await db.member('radmin');
    member = await db.member('rmember');
    await db.admin(`insert into admin_users (user_id, role) values ($1, 'super_admin'), ($2, 'admin'), ($3, 'admin'), ($4, 'admin')`,
      [superAdmin, finance, viewer, admin]);
  });

  afterAll(async () => {
    await db?.close();
  });

  describe('finance access', () => {
    it('only a Super Admin grants finance access, and nobody can grant it to themselves', async () => {
      expect(await code(db.as(admin, `select set_finance_role($1, 'manager')`, [admin]))).toBe('42501');
      expect(await code(db.as(admin, `update admin_users set finance_role = 'manager' where user_id = $1`, [admin]))).not.toBe('ok-changed');
      expect((await db.admin(`select finance_role from admin_users where user_id = $1`, [admin])).rows[0].finance_role).toBe('none');
      expect(await code(db.as(superAdmin, `select set_finance_role($1, 'manager')`, [finance]))).toBe('ok');
      expect(await code(db.as(superAdmin, `select set_finance_role($1, 'viewer')`, [viewer]))).toBe('ok');
      expect(await code(db.as(superAdmin, `select set_finance_role($1, 'manager')`, [member]))).toBe('P0002');
      expect(await code(db.as(superAdmin, `select set_finance_role($1, 'owner')`, [admin]))).toBe('22023');
      const log = (await db.admin(`select count(*)::int n from admin_audit_log where action = 'finance.set_role'`)).rows[0].n;
      expect(log).toBe(2);
    });

    it('admins without finance access and members see no financial data', async () => {
      await entry(finance, 'revenue', 'advertising', 1000);
      for (const uid of [admin, member]) {
        expect((await db.as(uid, `select * from finance_entries`)).rowCount).toBe(0);
        expect((await db.as(uid, `select * from advertisers`)).rowCount).toBe(0);
        expect(await code(db.as(uid, `select revenue_summary('2026-01-01', '2026-12-31')`))).toBe('42501');
        expect(await code(db.as(uid, `select finance_team()`))).toBe('42501');
      }
      expect((await db.as(viewer, `select * from finance_entries`)).rowCount).toBeGreaterThan(0);
      expect((await db.as(superAdmin, `select * from finance_entries`)).rowCount).toBeGreaterThan(0);
    });

    it('viewers read but cannot record, verify or void', async () => {
      expect(await code(entry(viewer, 'revenue', 'advertising', 50))).toBe('42501');
      const id = await entry(finance, 'revenue', 'advertising', 75);
      expect(await code(db.as(viewer, `select verify_finance_entry($1)`, [id]))).toBe('42501');
      expect(await code(db.as(viewer, `select void_finance_entry($1, 'wrong amount')`, [id]))).toBe('42501');
    });
  });

  describe('financial records', () => {
    it('entries start unverified and cannot be edited or deleted, only verified or voided', async () => {
      const id = (await db.as(finance,
        `insert into finance_entries (kind, category, amount_inr, entry_date, description, status, verified_by) values ('revenue', 'courses', 500, '2026-12-02', 'Course fee', 'verified', $1) returning id, status, verified_by`,
        [finance])).rows[0];
      expect(id.status).toBe('recorded');
      expect(id.verified_by).toBeNull();
      // No edit or delete rule for anyone: the row stays as it was.
      await db.as(finance, `update finance_entries set amount_inr = 5 where id = $1`, [id.id]).catch(() => null);
      await db.as(superAdmin, `delete from finance_entries where id = $1`, [id.id]).catch(() => null);
      expect((await db.admin(`select amount_inr::int a from finance_entries where id = $1`, [id.id])).rows[0].a).toBe(500);
      expect(await code(db.admin(`delete from finance_entries where id = $1`, [id.id]))).toBe('42501');
      expect(await code(db.as(finance, `select void_finance_entry($1, '')`, [id.id]))).toBe('22023');
      expect(await code(db.as(finance, `select verify_finance_entry($1)`, [id.id]))).toBe('ok');
      expect(await code(db.as(finance, `select verify_finance_entry($1)`, [id.id]))).toBe('22023');
      expect(await code(db.as(finance, `select void_finance_entry($1, 'Duplicate of bank entry')`, [id.id]))).toBe('ok');
      const row = (await db.admin(`select status, void_reason from finance_entries where id = $1`, [id.id])).rows[0];
      expect(row).toEqual({ status: 'void', void_reason: 'Duplicate of bank entry' });
      const actions = (await db.admin(`select action from admin_audit_log where target_id = $1 and action like 'finance.%' order by created_at`, [id.id])).rows.map((r) => r.action);
      expect(actions).toEqual(['finance.verified', 'finance.voided']);
    });

    it('rejects wrong categories, zero or negative amounts and future dates', async () => {
      expect(await code(entry(finance, 'revenue', 'founder_compensation', 10))).toBe('23514');
      expect(await code(entry(finance, 'expense', 'advertising', 10))).toBe('23514');
      expect(await code(entry(finance, 'revenue', 'advertising', 0))).toBe('23514');
      expect(await code(entry(finance, 'revenue', 'advertising', -5))).toBe('23514');
      expect(await code(entry(finance, 'revenue', 'advertising', 10, '2099-01-01'))).toBe('23514');
    });

    it('the summary keeps gross, deductions, net, expenses and unverified amounts apart', async () => {
      const ids = [
        await entry(finance, 'revenue', 'advertising', 10000, '2026-11-05'),
        await entry(finance, 'revenue', 'brand_partnership', 5000, '2026-11-06'),
        await entry(finance, 'refund', 'advertising', 1000, '2026-11-07'),
        await entry(finance, 'tax', 'gst', 1800, '2026-11-07'),
        await entry(finance, 'gateway_fee', 'razorpay', 200, '2026-11-07'),
        await entry(finance, 'expense', 'infrastructure', 2000, '2026-11-08'),
        await entry(finance, 'expense', 'founder_compensation', 3000, '2026-11-09'),
      ];
      for (const id of ids) await db.as(finance, `select verify_finance_entry($1)`, [id]);
      await entry(finance, 'revenue', 'advertising', 99999, '2026-11-10'); // not verified
      const s = (await db.as(viewer, `select revenue_summary('2026-11-01', '2026-11-30') s`)).rows[0].s;
      expect(Number(s.grossRevenue)).toBe(15000);
      expect(Number(s.refunds)).toBe(1000);
      expect(Number(s.taxes)).toBe(1800);
      expect(Number(s.gatewayFees)).toBe(200);
      expect(Number(s.netRevenue)).toBe(12000);
      expect(Number(s.expenses)).toBe(5000);
      expect(Number(s.resultAfterExpenses)).toBe(7000);
      expect(Number(s.unverified.revenue)).toBe(99999);
      expect(Number(s.expensesByCategory.founder_compensation)).toBe(3000);
      expect(Number(s.expensesByCategory.infrastructure)).toBe(2000);
      expect(Number(s.revenueBySource.advertising)).toBe(10000);
      expect(s.allocation).toBeUndefined();
    });
  });

  describe('allocation rules', () => {
    it('percentages must total 100; a finance manager proposes and only a Super Admin approves', async () => {
      expect(await code(db.as(finance,
        `insert into finance_allocation_rules (effective_from, operations_pct, reserve_pct) values ('2026-11-01', 50, 40)`))).toBe('23514');
      expect(await code(db.as(viewer,
        `insert into finance_allocation_rules (effective_from, operations_pct, reserve_pct) values ('2026-11-01', 60, 40)`))).toBe('42501');
      const rule = (await db.as(finance,
        `insert into finance_allocation_rules (effective_from, operations_pct, infrastructure_pct, development_pct, marketing_pct, founder_pct, reserve_pct, status)
         values ('2026-11-01', 30, 15, 20, 10, 10, 15, 'approved') returning id, status`)).rows[0];
      expect(rule.status).toBe('proposed');
      expect(await code(db.as(finance, `select decide_allocation_rule($1, true)`, [rule.id]))).toBe('42501');
      await db.as(superAdmin, `update finance_allocation_rules set founder_pct = 90 where id = $1`, [rule.id]).catch(() => null);
      expect(await code(db.admin(`update finance_allocation_rules set founder_pct = 90 where id = $1`, [rule.id]))).toBe('42501');
      expect((await db.admin(`select founder_pct::int f from finance_allocation_rules where id = $1`, [rule.id])).rows[0].f).toBe(10);
      let s = (await db.as(finance, `select revenue_summary('2026-11-01', '2026-11-30') s`)).rows[0].s;
      expect(s.allocation).toBeUndefined();
      expect(await code(db.as(superAdmin, `select decide_allocation_rule($1, true)`, [rule.id]))).toBe('ok');
      s = (await db.as(finance, `select revenue_summary('2026-11-01', '2026-11-30') s`)).rows[0].s;
      expect(Number(s.allocation.basis)).toBe(12000);
      expect(Number(s.allocation.founder)).toBe(1200);
      expect(Number(s.allocation.reserve)).toBe(1800);
      expect((await db.admin(`select count(*)::int n from admin_audit_log where action = 'finance.rule_approved'`)).rows[0].n).toBe(1);
      // A newer approved rule supersedes the older one.
      const next = (await db.as(finance,
        `insert into finance_allocation_rules (effective_from, operations_pct, reserve_pct) values ('2026-12-01', 70, 30) returning id`)).rows[0].id;
      await db.as(superAdmin, `select decide_allocation_rule($1, true)`, [next]);
      expect((await db.admin(`select status from finance_allocation_rules where id = $1`, [rule.id])).rows[0].status).toBe('superseded');
    });
  });

  describe('advertising', () => {
    it('finance managers manage advertisers and campaigns; other admins cannot', async () => {
      const adv = (await db.as(finance, `insert into advertisers (name, email, website) values ('Gita Books', 'ads@example.test', 'https://example.test') returning id`)).rows[0].id;
      expect(await code(db.as(finance, `insert into advertisers (name, website) values ('Bad', 'javascript:alert(1)')`))).toBe('23514');
      expect(await code(db.as(admin, `insert into advertisers (name) values ('Not allowed')`))).toBe('42501');
      const camp = (await db.as(finance,
        `insert into ad_campaigns (advertiser_id, name, placement, status, starts_on, ends_on, pricing, rate_inr, budget_inr) values ($1, 'Gita Jayanti', 'feed', 'active', '2026-12-01', '2026-12-31', 'fixed', 5000, 5000) returning id`,
        [adv])).rows[0].id;
      expect(await code(db.as(finance, `insert into ad_campaigns (advertiser_id, name, starts_on, ends_on) values ($1, 'Backwards', '2026-12-31', '2026-12-01')`, [adv]))).toBe('23514');
      expect(await code(db.as(finance, `delete from advertisers where id = $1`, [adv]))).toBe('23503');
      expect(await code(db.as(superAdmin, `update ad_campaigns set payment_status = 'paid' where id = $1`, [camp]))).toBe('ok');
    });

    it('the right sidebar keeps at most three ads; feed ads are separate and only advertisements', async () => {
      for (const n of [1, 2, 3]) expect(await code(db.as(admin, `insert into announcements (title, kind) values ($1, 'advertisement')`, [`Side ${n}`]))).toBe('ok');
      expect(await code(db.as(admin, `insert into announcements (title, kind) values ('Side 4', 'advertisement')`))).toBe('23514');
      expect(await code(db.as(admin, `insert into announcements (title, kind, placement) values ('Feed 1', 'advertisement', 'feed')`))).toBe('ok');
      expect(await code(db.as(admin, `insert into announcements (title, kind, placement) values ('Notice', 'announcement', 'feed')`))).toBe('23514');
      // Moving a feed ad into the full sidebar is refused.
      expect(await code(db.as(admin, `update announcements set placement = 'right_rail' where title = 'Feed 1'`))).toBe('23514');
      expect(await code(db.as(admin, `insert into announcements (title, kind, placement) values ('Bad', 'advertisement', 'popup')`))).toBe('23514');
    });

    it('feed frequency is an admin setting between 6 and 30 (or 0 for none)', async () => {
      expect((await db.as(member, `select feed_ad_every() n`)).rows[0].n).toBe(10);
      expect(await code(db.as(member, `select set_feed_ad_every(6)`))).toBe('42501');
      expect(await code(db.as(admin, `select set_feed_ad_every(2)`))).toBe('22023');
      expect(await code(db.as(admin, `select set_feed_ad_every(12)`))).toBe('ok');
      expect((await db.as(member, `select feed_ad_every() n`)).rows[0].n).toBe(12);
    });

    it('impressions and clicks count each member once a day and store no identity', async () => {
      const ad = (await db.admin(`select id from announcements where title = 'Feed 1'`)).rows[0].id;
      for (let i = 0; i < 3; i++) await db.as(member, `select record_ad_event($1, 'impression')`, [ad]);
      await db.as(admin, `select record_ad_event($1, 'impression')`, [ad]);
      await db.as(member, `select record_ad_event($1, 'click')`, [ad]);
      await db.as(member, `select record_ad_event($1, 'click')`, [ad]);
      expect(await code(db.as(null, `select record_ad_event($1, 'click')`, [ad]))).toBe('42501');
      const stats = (await db.admin(`select impressions, clicks from ad_daily_stats where ad_id = $1`, [ad])).rows[0];
      expect(stats).toEqual({ impressions: 2, clicks: 1 });
      const seen = (await db.admin(`select viewer from ad_event_seen where ad_id = $1`, [ad])).rows.map((r) => r.viewer);
      expect(seen.some((v: string) => v.includes(member))).toBe(false);
      expect(await code(db.as(member, `select * from ad_event_seen`))).toBe('42501');
      expect((await db.as(member, `select * from ad_daily_stats`)).rowCount).toBe(0);
      const perf = (await db.as(admin, `select ad_performance(30) p`)).rows[0].p;
      expect(perf.find((p: { title: string }) => p.title === 'Feed 1').impressions).toBe(2);
      expect(await code(db.as(member, `select ad_performance(30)`))).toBe('42501');
    });

    it('members can report an advertisement, but not an announcement through the ad type', async () => {
      const ad = (await db.admin(`select id from announcements where title = 'Feed 1'`)).rows[0].id;
      const rep = (await db.as(member,
        `insert into content_reports (reporter_id, target_type, target_id, reason) values ($1, 'ad', $2, 'scam') returning snapshot`, [member, ad])).rows[0];
      expect(rep.snapshot.title).toBe('Feed 1');
      await db.as(admin, `insert into announcements (title, kind) values ('Satsang notice', 'announcement')`);
      const notice = (await db.admin(`select id from announcements where title = 'Satsang notice'`)).rows[0].id;
      expect(await code(db.as(member,
        `insert into content_reports (reporter_id, target_type, target_id, reason) values ($1, 'ad', $2, 'spam')`, [member, notice]))).toBe('P0002');
      // Existing report types still work.
      expect(await code(db.as(member,
        `insert into content_reports (reporter_id, target_type, target_id, reason) values ($1, 'profile', $2, 'spam')`, [member, admin]))).toBe('ok');
    });
  });

  it('the website switch and the audit log cover the new tables', async () => {
    const n = (await db.admin(
      `select count(*)::int as n from pg_policies where policyname = 'lotus: website on and account active'
       and tablename in ('advertisers', 'ad_campaigns', 'ad_daily_stats', 'ad_event_seen', 'finance_entries', 'finance_allocation_rules')`,
    )).rows[0].n;
    expect(n).toBe(6);
    const total = (await db.admin(`select count(*)::int as n from pg_policies where policyname = 'lotus: website on and account active'`)).rows[0].n;
    expect(total).toBe(59); // 53 after file 11, + 4 tables in file 13, + 2 in file 14
    expect((await db.admin(`select count(*)::int n from admin_audit_log where action = 'insert.advertiser'`)).rows[0].n).toBeGreaterThan(0);
  });
});
