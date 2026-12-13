/**
 * UI/UX update (file 8, 20261207000000_ui_update.sql): right-sidebar pins, advertisements (max 3),
 * video posts, profile roles and links, and removing items from your own Activity.
 * Every case runs as a real database role, like requests from the browser.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { code, createDb, PG_URL, uploaded, type Db } from './harness';

const run = PG_URL ? describe : describe.skip;

run.each(['production', 'existing', 'fresh'] as const)('LOTUS UI update (database, %s project)', (setup) => {
  let db: Db;
  let admin: string;
  let creator: string;
  let member: string;
  let other: string;
  let community: string;
  let event: string;
  let listing: string;

  beforeAll(async () => {
    db = await createDb('ui', setup);
    admin = await db.member('uadmin');
    creator = await db.member('ucreator');
    member = await db.member('umember');
    other = await db.member('uother');
    await db.admin(`insert into admin_users (user_id) values ($1)`, [admin]);
    await db.admin(
      `insert into creator_applications (user_id, country, state_city, spiritual_interests, content_categories, content_sources, declarations_accepted, accuracy_confirmed)
       values ($1, 'India', 'Mayapur', '{Bhakti Yoga}', '{Articles}', '{Original Content}', true, true)`,
      [creator],
    );
    await db.admin(`update creator_applications set status = 'approved' where user_id = $1`, [creator]);
    community = (await db.as(admin, `insert into communities (name) values ('Kirtan Lovers') returning id`)).rows[0].id;
    event = (await db.as(admin, `insert into events (title, starts_at) values ('Gaura Purnima', now() + interval '3 days') returning id`)).rows[0].id;
    await db.admin(`insert into market_sellers (user_id) values ($1) on conflict do nothing`, [member]);
    listing = (await db.as(member, `insert into market_listings (seller_id, title, price) values ($1, 'Tulasi mala', 250) returning id`, [member])).rows[0].id;
  });

  afterAll(async () => {
    await db?.close();
  });

  describe('Right sidebar pins', () => {
    it('only administrators can pin or unpin', async () => {
      expect(await code(db.as(member, `select public.set_featured('community', $1, true)`, [community]))).toBe('42501');
      expect(await code(db.as(null, `select public.set_featured('community', $1, true)`, [community]))).not.toBe('ok');
      expect(await code(db.as(member, `insert into featured_items (kind, item_id) values ('event', $1)`, [event]))).toBe('42501');
      for (const [kind, id] of [
        ['community', community],
        ['event', event],
        ['listing', listing],
      ]) {
        expect(await code(db.as(admin, `select public.set_featured($1, $2, true)`, [kind, id]))).toBe('ok');
      }
      // Pinning twice is harmless.
      expect(await code(db.as(admin, `select public.set_featured('event', $1, true)`, [event]))).toBe('ok');
      const seen = await db.as(member, `select kind from featured_items order by kind`);
      expect(seen.rows.map((r) => r.kind)).toEqual(['community', 'event', 'listing']);
      expect(await code(db.as(admin, `select public.set_featured('event', gen_random_uuid()::text, true)`))).toBe('P0002');
      expect(await code(db.as(admin, `select public.set_featured('poster', $1, true)`, [event]))).toBe('22023');
      await db.as(admin, `select public.set_featured('listing', $1, false)`, [listing]);
      expect((await db.as(member, `select 1 from featured_items where kind = 'listing'`)).rowCount).toBe(0);
    });

    it('records pins in the audit log', async () => {
      const r = await db.admin(`select count(*)::int as n from admin_audit_log where action like '%.featured'`);
      expect(r.rows[0].n).toBeGreaterThanOrEqual(3);
    });
  });

  describe('Advertisements', () => {
    it('allows at most three, and announcements are not counted', async () => {
      for (const n of [1, 2, 3]) expect(await code(db.as(admin, `insert into announcements (title, kind) values ($1, 'advertisement')`, [`Ad ${n}`]))).toBe('ok');
      expect(await code(db.as(admin, `insert into announcements (title, kind) values ('Ad 4', 'advertisement')`))).toBe('23514');
      expect(await code(db.as(admin, `insert into announcements (title, kind) values ('Notice', 'announcement')`))).toBe('ok');
      const notice = (await db.admin(`select id from announcements where title = 'Notice'`)).rows[0].id;
      expect(await code(db.as(admin, `update announcements set kind = 'advertisement' where id = $1`, [notice]))).toBe('23514');
      // Editing an existing ad is still fine; removing one frees a slot.
      expect(await code(db.as(admin, `update announcements set title = 'Ad 1 (edited)' where title = 'Ad 1'`))).toBe('ok');
      await db.as(admin, `delete from announcements where title = 'Ad 2'`);
      expect(await code(db.as(admin, `insert into announcements (title, kind) values ('Ad 5', 'advertisement')`))).toBe('ok');
    });

    it('members cannot create advertisements', async () => {
      expect(await code(db.as(member, `insert into announcements (title, kind) values ('Mine', 'advertisement')`))).not.toBe('ok');
      expect(await code(db.as(member, `insert into announcements (title, kind) values ('Mine', 'announcement')`))).toBe('42501');
    });
  });

  describe('Video posts', () => {
    it('an approved creator posts a video they uploaded, and the feed shows it', async () => {
      const url = await uploaded(db, 'reels', `${creator}/talk.mp4`);
      const id = (await db.as(creator, `insert into posts (author_id, content, video_url) values ($1, '', $2) returning id`, [creator, url])).rows[0].id;
      const r = await db.as(member, `select video_url from post_feed where id = $1`, [id]);
      expect(r.rows[0].video_url).toBe(url);
    });

    it('rejects videos from elsewhere, other members’ files, and photos plus a video', async () => {
      expect(await code(db.as(creator, `insert into posts (author_id, content, video_url) values ($1, 'x', 'https://evil.example/v.mp4')`, [creator]))).toBe('23514');
      const theirs = await uploaded(db, 'reels', `${member}/v.mp4`);
      expect(await code(db.as(creator, `insert into posts (author_id, content, video_url) values ($1, 'x', $2)`, [creator, theirs]))).toBe('23514');
      const vid = await uploaded(db, 'reels', `${creator}/b.mp4`);
      const img = await uploaded(db, 'post-images', `${creator}/a.jpg`);
      expect(await code(db.as(creator, `insert into posts (author_id, content, image_urls, video_url) values ($1, 'x', array[$2], $3)`, [creator, img, vid]))).toBe('23514');
    });

    it('members who are not approved creators still cannot post', async () => {
      const vid = await uploaded(db, 'reels', `${member}/m.mp4`);
      expect(await code(db.as(member, `insert into posts (author_id, content, video_url) values ($1, '', $2)`, [member, vid]))).toBe('42501');
    });
  });

  describe('Profile roles and links', () => {
    it('accepts up to three roles from the list', async () => {
      expect(await code(db.as(member, `update profiles set role = 'Devotee, Student, Teacher' where id = $1`, [member]))).toBe('ok');
      expect(await code(db.as(member, `update profiles set role = 'Devotee, Student, Teacher, Guru' where id = $1`, [member]))).toBe('23514');
      expect(await code(db.as(member, `update profiles set role = 'LOTUS Administrator' where id = $1`, [member]))).toBe('23514');
    });

    it('accepts up to five http(s) links', async () => {
      expect(await code(db.as(member, `update profiles set links = array['https://a.example', 'http://b.example'] where id = $1`, [member]))).toBe('ok');
      expect(await code(db.as(member, `update profiles set links = array['javascript:alert(1)'] where id = $1`, [member]))).toBe('23514');
      expect(await code(db.as(member, `update profiles set links = array['https://1.ex','https://2.ex','https://3.ex','https://4.ex','https://5.ex','https://6.ex'] where id = $1`, [member]))).toBe('23514');
      expect(await code(db.as(other, `update profiles set links = array['https://x.example'] where id = $1`, [member]))).toBe('ok');
      // RLS: the update above touched nothing.
      expect((await db.admin(`select links from profiles where id = $1`, [member])).rows[0].links).toEqual(['https://a.example', 'http://b.example']);
    });

    it('older roles stay until the member changes them', async () => {
      await db.admin(`update profiles set role = 'Bhakta of Mayapur' where id = $1`, [other]);
      expect(await code(db.as(other, `update profiles set bio = 'Hare Krishna' where id = $1`, [other]))).toBe('ok');
    });
  });

  describe('Removing items from your own Activity', () => {
    it('a member hides their own item; nothing is deleted', async () => {
      expect(await code(db.as(member, `insert into activity_hidden (item_key) values ('p123e4567-e89b-12d3-a456-426614174000')`))).toBe('ok');
      expect((await db.as(other, `select 1 from activity_hidden where user_id = $1`, [member])).rowCount).toBe(1);
      expect((await db.admin(`select count(*)::int as n from market_listings where id = $1`, [listing])).rows[0].n).toBe(1);
    });

    it('nobody can hide or un-hide another member’s activity', async () => {
      expect(await code(db.as(other, `insert into activity_hidden (user_id, item_key) values ($1, 'cabc')`, [member]))).toBe('42501');
      await db.as(other, `delete from activity_hidden where user_id = $1`, [member]);
      expect((await db.admin(`select 1 from activity_hidden where user_id = $1`, [member])).rowCount).toBe(1);
      expect(await code(db.as(null, `insert into activity_hidden (item_key) values ('cabc')`))).not.toBe('ok');
      expect(await code(db.as(member, `insert into activity_hidden (item_key) values ('x; drop table posts')`))).toBe('23514');
    });
  });

  it('the website switch also covers the new tables', async () => {
    const r = await db.admin(
      `select tablename from pg_policies where policyname = 'lotus: website on and account active' and tablename in ('featured_items', 'activity_hidden') order by 1`,
    );
    expect(r.rows.map((x) => x.tablename)).toEqual(['activity_hidden', 'featured_items']);
  });
});
