/**
 * 13 Dec 2026 update (file 13, 20261214000000_privacy_creators_marketplace.sql):
 * profile privacy, automatic creator approval, communities without admin approval,
 * Super Community consent, audio for reels and stories, Marketplace shops and bookings.
 * Every case runs as a real database role, like requests from the browser.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { code, createDb, PG_URL, uploaded, type Db } from './harness';

const run = PG_URL ? describe : describe.skip;

run.each(['production', 'existing', 'fresh'] as const)('LOTUS privacy, creators and marketplace (database, %s project)', (setup) => {
  let db: Db;
  let admin: string;
  let owner: string;
  let friend: string;
  let stranger: string;
  let creator2: string;

  const apply = (uid: string) =>
    db.as(
      uid,
      `insert into creator_applications (user_id, country, state_city, spiritual_interests, content_categories, content_sources, declarations_accepted, accuracy_confirmed)
       values ($1, 'India', 'Mayapur', '{Bhakti Yoga}', '{Articles}', '{Original Content}', true, true)`,
      [uid],
    );
  const settings = (uid: string, col: string, value: string) =>
    db.as(uid, `insert into user_settings (user_id, ${col}) values ($1, $2) on conflict (user_id) do update set ${col} = $2`, [uid, value]);

  beforeAll(async () => {
    db = await createDb('privacy', setup);
    admin = await db.member('padmin');
    owner = await db.member('powner');
    friend = await db.member('pfriend');
    stranger = await db.member('pstranger');
    creator2 = await db.member('pcreator2');
    await db.admin(`insert into admin_users (user_id) values ($1)`, [admin]);
    await db.as(owner, `insert into friendships (requester_id, addressee_id) values ($1, $2)`, [owner, friend]);
    await db.as(friend, `update friendships set accepted = true where requester_id = $1 and addressee_id = $2`, [owner, friend]);
  });

  afterAll(async () => {
    await db?.close();
  });

  describe('profile privacy', () => {
    it('About and Soulmate are hidden until the owner allows them', async () => {
      const about = async (viewer: string, of = owner) =>
        (await db.as(viewer, `select get_profile_about($1) as a`, [of])).rows[0].a as { about: boolean; soulmates: boolean; maritalStatus: string | null };
      expect((await about(friend)).about).toBe(false);
      expect((await about(friend)).soulmates).toBe(false);
      expect((await about(owner)).about).toBe(true);
      expect((await about(admin)).about).toBe(true);
      await settings(owner, 'about_visibility', 'friends');
      expect((await about(friend)).about).toBe(true);
      expect((await about(stranger)).about).toBe(false);
      await settings(owner, 'about_visibility', 'everyone');
      expect((await about(stranger)).about).toBe(true);
      await db.as(owner, `insert into user_blocks (blocker_id, blocked_id) values ($1, $2)`, [owner, stranger]);
      expect((await about(stranger)).about).toBe(false);
      await db.as(owner, `delete from user_blocks where blocker_id = $1 and blocked_id = $2`, [owner, stranger]);
      expect(await code(settings(owner, 'about_visibility', 'nobody'))).toBe('23514');
      await settings(owner, 'about_visibility', 'only_me');
    });

    it('Marital Status moves off the public profile and follows About', async () => {
      await db.as(owner, `update profiles set marital_status = 'Married' where id = $1`, [owner]);
      expect((await db.as(stranger, `select marital_status from profiles where id = $1`, [owner])).rows[0].marital_status).toBeNull();
      const ms = async (viewer: string) => (await db.as(viewer, `select get_profile_about($1) as a`, [owner])).rows[0].a.maritalStatus;
      expect(await ms(owner)).toBe('Married');
      expect(await ms(stranger)).toBeNull();
      await settings(owner, 'about_visibility', 'everyone');
      expect(await ms(stranger)).toBe('Married');
      // Clearing it works too.
      await db.as(owner, `update profiles set marital_status = '' where id = $1`, [owner]);
      expect(await ms(owner)).toBe('');
      await settings(owner, 'about_visibility', 'only_me');
    });

    it('skills, certificates and the Present Address follow About', async () => {
      await db.admin(`insert into skills (user_id, name, level, icon) values ($1, 'Mridanga', 'Intermediate', 'other')`, [owner]);
      const skills = async (viewer: string) => (await db.as(viewer, `select 1 from skills where user_id = $1`, [owner])).rowCount;
      expect(await skills(owner)).toBe(1);
      expect(await skills(friend)).toBe(0);
      await settings(owner, 'about_visibility', 'friends');
      expect(await skills(friend)).toBe(1);
      expect(await skills(stranger)).toBe(0);
      await db.as(owner, `update profiles set location = 'Mayapur' where id = $1`, [owner]);
      await settings(owner, 'present_address_visibility', 'everyone');
      expect((await db.as(stranger, `select get_present_address($1) as a`, [owner])).rows[0].a).toBeNull(); // About hidden from strangers
      expect((await db.as(friend, `select get_present_address($1) as a`, [owner])).rows[0].a).toBe('Mayapur');
      await settings(owner, 'about_visibility', 'only_me');
    });

    it('Soulmate lists follow the owner\'s choice', async () => {
      const list = async (viewer: string) =>
        (await db.as(viewer, `select 1 from friendships where accepted and (requester_id = $1 or addressee_id = $1)`, [owner])).rowCount;
      expect(await list(owner)).toBe(1);
      expect(await list(friend)).toBe(1); // their own Soulmate link
      expect(await list(stranger)).toBe(0);
      await settings(owner, 'soulmates_visibility', 'everyone');
      expect(await list(stranger)).toBe(1);
      await settings(owner, 'soulmates_visibility', 'only_me');
      expect(await list(stranger)).toBe(0);
      expect(await list(admin)).toBe(1);
    });

    it('courses and badges are private', async () => {
      await db.as(admin, `insert into user_badges (user_id, name, description) values ($1, 'Seva Star', '')`, [owner]);
      expect((await db.as(owner, `select 1 from user_badges where user_id = $1`, [owner])).rowCount).toBe(1);
      expect((await db.as(friend, `select 1 from user_badges where user_id = $1`, [owner])).rowCount).toBe(0);
    });
  });

  describe('creators and communities', () => {
    it('creator applications are approved automatically', async () => {
      expect(await code(apply(owner))).toBe('ok');
      const r = (await db.admin(`select status, reviewed_at from creator_applications where user_id = $1`, [owner])).rows[0];
      expect(r.status).toBe('approved');
      expect(r.reviewed_at).not.toBeNull();
      expect((await db.as(owner, `select can_publish_content() as ok`)).rows[0].ok).toBe(true);
    });

    it('only members who completed the Creator form create communities, without approval', async () => {
      expect(await code(db.as(stranger, `insert into communities (name) values ('Not yet')`))).toBe('42501');
      const id = (await db.as(owner, `insert into communities (name) values ('Bhakti Circle') returning id`)).rows[0].id;
      const m = (await db.admin(`select role from community_members where community_id = $1 and user_id = $2`, [id, owner])).rows[0];
      expect(m.role).toBe('admin');
      expect((await db.admin(`select created_by from communities where id = $1`, [id])).rows[0].created_by).toBe(owner);
    });

    it('Super Community: own communities join at once, others need their admin\'s consent', async () => {
      await apply(creator2);
      const sup = String((await db.as(owner, `insert into communities (name) values ('Bhakti Network') returning id`)).rows[0].id);
      const mine = String((await db.as(owner, `insert into communities (name) values ('Kirtan Group') returning id`)).rows[0].id);
      const theirs = String((await db.as(creator2, `insert into communities (name) values ('Gita Study') returning id`)).rows[0].id);
      // Must be a Super Community first.
      expect(await code(db.as(owner, `select request_super_community_link($1, $2)`, [sup, mine]))).toBe('23514');
      await db.as(owner, `update communities set is_super = true where id = $1`, [sup]);
      // Someone else cannot turn on Super Community for it.
      await db.as(creator2, `update communities set is_super = false where id = $1`, [sup]);
      expect((await db.admin(`select is_super from communities where id = $1`, [sup])).rows[0].is_super).toBe(true);

      expect((await db.as(owner, `select request_super_community_link($1, $2) as r`, [sup, mine])).rows[0].r).toBe('added');
      expect(String((await db.admin(`select parent_id from communities where id = $1`, [mine])).rows[0].parent_id)).toBe(sup);

      expect((await db.as(owner, `select request_super_community_link($1, $2) as r`, [sup, theirs])).rows[0].r).toBe('requested');
      expect((await db.admin(`select parent_id from communities where id = $1`, [theirs])).rows[0].parent_id).toBeNull();
      // Only the invited community's admin answers.
      const inv = (await db.as(creator2, `select id from super_community_invites where community_id = $1 and status = 'pending'`, [theirs])).rows[0].id;
      expect(await code(db.as(owner, `select respond_super_community_invite($1, true)`, [inv]))).toBe('42501');
      expect(await code(db.as(stranger, `select request_super_community_link($1, $2)`, [sup, theirs]))).toBe('42501');
      expect(await code(db.as(owner, `insert into super_community_invites (super_id, community_id, requested_by) values ($1, $2, $3)`, [sup, theirs, owner]))).toBe('42501');
      expect((await db.as(stranger, `select 1 from super_community_invites`)).rowCount).toBe(0);
      expect((await db.admin(`select count(*)::int n from notifications where user_id = $1 and link = '/settings/communities'`, [creator2])).rows[0].n).toBe(1);
      await db.as(creator2, `select respond_super_community_invite($1, true)`, [inv]);
      expect(String((await db.admin(`select parent_id from communities where id = $1`, [theirs])).rows[0].parent_id)).toBe(sup);
      expect(await code(db.as(creator2, `select respond_super_community_invite($1, false)`, [inv]))).toBe('22023');
    });
  });

  describe('audio', () => {
    it('creators and admins add library tracks; reels and stories carry own or library audio', async () => {
      const track = await uploaded(db, 'audio', `${owner}/kirtan.mp3`);
      const strangers = await uploaded(db, 'audio', `${stranger}/mine.mp3`);
      expect(await code(db.as(stranger, `insert into audio_tracks (uploader_id, title, audio_url) values ($1, 'Mine', $2)`, [stranger, strangers]))).toBe('42501');
      expect(await code(db.as(owner, `insert into audio_tracks (uploader_id, title, audio_url) values ($1, 'Hare Krishna kirtan', $2)`, [owner, track]))).toBe('ok');
      const notMine = await uploaded(db, 'audio', `${creator2}/x.mp3`);
      expect(await code(db.as(owner, `insert into audio_tracks (uploader_id, title, audio_url) values ($1, 'Stolen', $2)`, [owner, notMine]))).toBe('23514');

      const video = await uploaded(db, 'reels', `${creator2}/r.mp4`);
      // Library track by someone else: allowed.
      expect(await code(db.as(creator2, `insert into reels (author_id, video_url, audio_url) values ($1, $2, $3)`, [creator2, video, track]))).toBe('ok');
      // Own upload: allowed. Someone else's upload that is not in the library: refused.
      expect(await code(db.as(creator2, `insert into reels (author_id, video_url, audio_url) values ($1, $2, $3)`, [creator2, video, notMine]))).toBe('ok');
      const ownersPrivate = await uploaded(db, 'audio', `${owner}/private.mp3`);
      expect(await code(db.as(creator2, `insert into reels (author_id, video_url, audio_url) values ($1, $2, $3)`, [creator2, video, ownersPrivate]))).toBe('23514');
      const img = await uploaded(db, 'stories', `${owner}/s.jpg`);
      expect(await code(db.as(owner, `insert into stories (user_id, image_url, audio_url) values ($1, $2, $3)`, [owner, img, track]))).toBe('ok');
      // Audio files in use are kept by the daily cleanup.
      await db.admin(`update storage.objects set created_at = now() - interval '2 days' where bucket_id = 'audio'`);
      const orphans = (await db.admin(`select path from list_orphaned_media('audio')`)).rows.map((r) => r.path);
      expect(orphans.sort()).toEqual([`${owner}/private.mp3`, `${stranger}/mine.mp3`].sort());
    });
  });

  describe('marketplace', () => {
    it('anyone browses; only approved shops list items', async () => {
      expect(await code(db.as(stranger, `insert into market_listings (seller_id, title, price) values ($1, 'Mala', 100)`, [stranger]))).toBe('42501');
      expect(await code(db.as(stranger, `insert into market_sellers (user_id) values ($1)`, [stranger]))).toBe('42501');
      const req = (await db.as(stranger, `insert into booking_requests (user_id, kind, title, message) values ($1, 'shop', 'Tulasi Crafts', 'Handmade malas') returning id`, [stranger])).rows[0].id;
      expect(await code(db.as(stranger, `insert into booking_requests (user_id, kind, title) values ($1, 'shop', 'Again')`, [stranger]))).toBe('23505');
      expect((await db.as(friend, `select 1 from booking_requests`)).rowCount).toBe(0);
      expect(await code(db.as(stranger, `select decide_booking_request($1, true)`, [req]))).toBe('42501');
      await db.as(admin, `select decide_booking_request($1, true, 'Welcome')`, [req]);
      expect((await db.as(stranger, `select is_market_seller() as s`)).rows[0].s).toBe(true);
      expect(await code(db.as(stranger, `insert into market_listings (seller_id, title, price) values ($1, 'Mala', 100)`, [stranger]))).toBe('ok');
      await db.as(admin, `select set_market_seller_active($1, false)`, [stranger]);
      expect(await code(db.as(stranger, `insert into market_listings (seller_id, title, price) values ($1, 'Mala 2', 100)`, [stranger]))).toBe('42501');
      await db.as(admin, `select set_market_seller_active($1, true)`, [stranger]);
      // Ad bookings arrive in the same place.
      const ad = (await db.as(friend, `insert into booking_requests (user_id, kind, title) values ($1, 'ad', 'Festival banner') returning id`, [friend])).rows[0].id;
      await db.as(admin, `select decide_booking_request($1, true)`, [ad]);
      expect((await db.as(friend, `select is_market_seller() as s`)).rows[0].s).toBe(false);
    });

    it('shop owners add categories and remove only their own', async () => {
      // Production uses text ids (the app makes them from the name); other setups number them.
      const textId = (await db.admin(`select data_type from information_schema.columns where table_name = 'market_categories' and column_name = 'id'`)).rows[0].data_type === 'text';
      const addCat = (uid: string, name: string) =>
        textId
          ? db.as(uid, `insert into market_categories (id, name) values ($2, $1) returning id`, [name, name.toLowerCase().replace(/\W+/g, '-') + Math.random().toString(36).slice(2, 6)])
          : db.as(uid, `insert into market_categories (name) values ($1) returning id`, [name]);
      expect(await code(addCat(friend, 'Books'))).toBe('42501');
      const c = (await addCat(stranger, 'Tulasi malas')).rows[0].id;
      expect((await db.admin(`select created_by from market_categories where id = $1`, [c])).rows[0].created_by).toBe(stranger);
      expect(await code(addCat(stranger, 'tulasi MALAS'))).toBe('23505');
      const adminCat = (await addCat(admin, 'Deity items')).rows[0].id;
      expect((await db.as(stranger, `delete from market_categories where id = $1`, [adminCat])).rowCount).toBe(0);
      const l = (await db.as(stranger, `insert into market_listings (seller_id, title, price, category_id) values ($1, 'Neck mala', 50, $2) returning id`, [stranger, String(c)])).rows[0].id;
      expect((await db.as(stranger, `delete from market_categories where id = $1`, [c])).rowCount).toBe(1);
      expect((await db.admin(`select category_id from market_listings where id = $1`, [l])).rows[0].category_id).toBeNull();
    });
  });

  it('the website switch covers the new tables', async () => {
    const n = (await db.admin(
      `select count(*)::int as n from pg_policies where policyname = 'lotus: website on and account active'
       and tablename in ('super_community_invites', 'audio_tracks', 'market_sellers', 'booking_requests')`,
    )).rows[0].n;
    expect(n).toBe(4);
  });
});
