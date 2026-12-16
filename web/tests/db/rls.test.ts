/**
 * Row level security, ownership and integrity tests for the LOTUS backend.
 * Every "denied" case is run as a real member role, never by hiding UI.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { code, createDb, PG_URL, uploaded, type Db } from './harness';

const run = PG_URL ? describe : describe.skip;
if (!PG_URL) console.warn('LOTUS_TEST_PG_URL is not set: database tests skipped.');

// Every test runs three times: on the stand-in for the original schema, on the real production schema,
// and on a brand-new project (base_schema.sql).
run.each(['existing', 'production', 'fresh'] as const)('LOTUS backend (database, %s project)', (setup) => {
  let db: Db;
  let asha: string; // approved creator
  let bhima: string; // member
  let chitra: string; // member
  let admin: string;

  /** A post by Asha, created through RLS as Asha. */
  const post = async (content: string, visibility = 'public', images: string[] = []) =>
    (
      await db.as(asha, `insert into posts (author_id, content, visibility, image_urls) values ($1, $2, $3, $4) returning id`, [
        asha,
        content,
        visibility,
        images,
      ])
    ).rows[0].id as string;

  beforeAll(async () => {
    db = await createDb('rls', setup);
    asha = await db.member('asha');
    bhima = await db.member('bhima');
    chitra = await db.member('chitra');
    admin = await db.member('admin');
    await db.admin(`insert into admin_users (user_id) values ($1)`, [admin]);
    // Asha is an approved Content Creator.
    await db.admin(
      `insert into creator_applications (user_id, country, state_city, spiritual_interests, content_categories, content_sources, declarations_accepted, accuracy_confirmed)
       values ($1, 'India', 'Mayapur', '{Bhakti Yoga}', '{Articles}', '{Original Content}', true, true)`,
      [asha],
    );
    await db.admin(`update creator_applications set status = 'approved' where user_id = $1`, [asha]);
  });

  afterAll(async () => {
    await db?.close();
  });

  it('applies all migrations in order, twice (idempotent)', async () => {
    expect(db.migrationsApplied.slice(2)).toEqual([
      '20261201000000_creator_applications.sql',
      '20261202000000_frontend_features.sql',
      '20261202500000_existing_project_compat.sql',
      '20261203000000_backend_core.sql',
      '20261204000000_final_integration.sql',
      '20261205000000_backfill_member_profiles.sql',
      '20261206000000_admin_panel.sql',
      '20261207000000_ui_update.sql',
      '20261210000000_admin_sections.sql',
      '20261211000000_communities.sql',
      '20261212000000_revenue.sql',
      '20261213000000_stories_address_privacy.sql',
      '20261214000000_privacy_creators_marketplace.sql',
      '20261216000000_reels_social.sql',
    ]);
    const { readFileSync } = await import('node:fs');
    const path = await import('node:path');
    for (const f of db.migrationsApplied.slice(2)) {
      await db.admin(readFileSync(path.resolve(__dirname, '../../supabase/migrations', f), 'utf8'));
    }
  });

  it('members who signed up before the profile trigger existed get a profile, so /feed can load them', async () => {
    const { readFileSync } = await import('node:fs');
    const path = await import('node:path');
    // A login with no profile row (signed up before the LOTUS tables were installed).
    const early = (await db.admin(`insert into auth.users (email, email_confirmed_at) values ('early@example.test', now()) returning id`)).rows[0].id as string;
    await db.admin(`delete from public.profiles where id = $1`, [early]);
    expect((await db.as(early, `select id from profiles where id = $1`, [early])).rowCount).toBe(0);
    const sql = readFileSync(path.resolve(__dirname, '../../supabase/migrations/20261205000000_backfill_member_profiles.sql'), 'utf8');
    const ashaBefore = (await db.admin(`select username, full_name from profiles where id = $1`, [asha])).rows[0];
    await db.admin(sql);
    await db.admin(sql);
    // The queries /feed makes after sign-in, as that member.
    expect((await db.as(early, `select id, username from profiles where id = $1`, [early])).rows[0].username).toBe('early');
    expect((await db.as(early, `select email from profile_private where id = $1`, [early])).rows[0].email).toBe('early@example.test');
    expect(await code(db.as(early, `select * from post_feed order by created_at desc, id desc limit 11`))).toBe('ok');
    // Existing profiles are left exactly as they were.
    expect((await db.admin(`select username, full_name from profiles where id = $1`, [asha])).rows[0]).toEqual(ashaBefore);
  });

  it('the fresh-project base schema refuses to run on a project that already has LOTUS', async () => {
    const { readFileSync } = await import('node:fs');
    const path = await import('node:path');
    const before = (await db.admin(`select count(*)::int n from pg_policies where schemaname = 'public'`)).rows[0].n;
    const sql = readFileSync(path.resolve(__dirname, '../../supabase/migrations/20261130000000_base_schema.sql'), 'utf8');
    const c = await db.pool.connect();
    try {
      expect(await code(c.query(sql))).toBe('P0001');
      await c.query('rollback');
    } finally {
      c.release();
    }
    expect((await db.admin(`select count(*)::int n from pg_policies where schemaname = 'public'`)).rows[0].n).toBe(before);
  });

  describe('authentication boundary', () => {
    it('visitors without a session cannot read member data', async () => {
      for (const t of ['profiles', 'posts', 'post_feed', 'messages', 'notifications', 'profile_private', 'stories']) {
        expect(await code(db.as(null, `select * from ${t} limit 1`)), t).toBe('42501');
      }
    });
    it('visitors cannot call member functions', async () => {
      expect(await code(db.as(null, `select set_post_reaction(gen_random_uuid(), 'like')`))).toBe('42501');
    });
  });

  describe('profiles: public fields, private email, Present Address', () => {
    it('members see neither the email nor (by default) the Present Address of others', async () => {
      const r = await db.as(bhima, `select * from profiles where id = $1`, [asha]);
      // The address no longer sits on the member-readable profiles row.
      expect(r.rows[0].location).toBe('');
      expect(r.rows[0]).not.toHaveProperty('email');
      const priv = await db.as(bhima, `select * from profile_private where id = $1`, [asha]);
      expect(priv.rowCount).toBe(0);
    });
    it('Present Address follows the owner\'s choice: everyone, Soulmates (default) or only me', async () => {
      // The production sign-up function (handle_new_user) keeps the home town as the address.
      const addr = setup === 'production' ? 'Mayapur' : 'asha street, Mayapur, India';
      const see = async (who: string | null) => (await db.as(who, `select get_present_address($1) as a`, [asha])).rows[0].a;
      expect(await see(asha)).toBe(addr);
      expect(await see(admin)).toBe(addr);
      expect(await see(bhima)).toBeNull(); // default: Soulmates only, and Bhima is not one
      expect(await code(db.as(null, `select get_present_address($1)`, [asha]))).toBe('42501');
      // The address is part of About, which is hidden until the owner shares it (file 13).
      await db.as(asha, `insert into user_settings (user_id, about_visibility) values ($1, 'everyone')
                         on conflict (user_id) do update set about_visibility = 'everyone'`, [asha]);

      await db.as(asha, `insert into friendships (requester_id, addressee_id) values ($1, $2)`, [asha, bhima]);
      expect(await see(bhima)).toBeNull(); // a request is not a Soulmate yet
      await db.as(bhima, `update friendships set accepted = true where requester_id = $1 and addressee_id = $2`, [asha, bhima]);
      expect(await see(bhima)).toBe(addr);
      expect(await see(chitra)).toBeNull();

      await db.as(asha, `insert into user_settings (user_id, present_address_visibility) values ($1, 'everyone')
                         on conflict (user_id) do update set present_address_visibility = 'everyone'`, [asha]);
      expect(await see(chitra)).toBe(addr);
      await db.as(asha, `insert into user_blocks (blocker_id, blocked_id) values ($1, $2)`, [asha, chitra]);
      expect(await see(chitra)).toBeNull();
      await db.as(asha, `delete from user_blocks where blocker_id = $1 and blocked_id = $2`, [asha, chitra]);

      await db.as(asha, `update user_settings set present_address_visibility = 'only_me' where user_id = $1`, [asha]);
      expect(await see(bhima)).toBeNull();
      expect(await see(chitra)).toBeNull();
      expect(await see(asha)).toBe(addr);
      expect(await code(db.as(asha, `update user_settings set present_address_visibility = 'nobody' where user_id = $1`, [asha]))).toBe('23514');

      // Editing the address through profiles moves it to the owner-only row at once.
      await db.as(asha, `update profiles set location = 'Temple road, Puri' where id = $1`, [asha]);
      expect((await db.as(bhima, `select location from profiles where id = $1`, [asha])).rows[0].location).toBe('');
      expect(await see(asha)).toBe('Temple road, Puri');
      expect((await db.as(admin, `select location from admin_list_members('asha', 5, 0)`)).rows[0].location).toBe('Temple road, Puri');
      await db.admin(`update profile_private set present_address = $2 where id = $1`, [asha, addr]);
      await db.admin(`delete from user_settings where user_id = $1`, [asha]);
      await db.admin(`delete from friendships where requester_id = $1 and addressee_id = $2`, [asha, bhima]);
    });
    it('the owner reads their own email', async () => {
      const priv = await db.as(asha, `select email from profile_private where id = $1`, [asha]);
      expect(priv.rows[0].email).toBe('asha@example.test');
    });
    it('the email follows a login-email change', async () => {
      await db.admin(`update auth.users set email = 'asha.new@example.test' where id = $1`, [asha]);
      const priv = await db.as(asha, `select email from profile_private where id = $1`, [asha]);
      expect(priv.rows[0].email).toBe('asha.new@example.test');
    });
    it('members cannot change their own private row directly or anyone else', async () => {
      expect(await code(db.as(bhima, `update profile_private set email = 'x@y.z' where id = $1`, [bhima]))).toBe('42501');
    });
    it('members cannot edit another profile or verify themselves', async () => {
      const r = await db.as(bhima, `update profiles set bio = 'hacked' where id = $1`, [asha]);
      expect(r.rowCount).toBe(0);
      await db.as(bhima, `update profiles set is_verified = true, bio = 'Hare Krishna' where id = $1`, [bhima]);
      const me = await db.admin(`select is_verified, bio from profiles where id = $1`, [bhima]);
      expect(me.rows[0]).toEqual({ is_verified: false, bio: 'Hare Krishna' });
    });
    it('validates website, username and marital status', async () => {
      expect(await code(db.as(bhima, `update profiles set website = 'javascript:alert(1)' where id = $1`, [bhima]))).toBe('23514');
      expect(await code(db.as(bhima, `update profiles set username = 'no spaces!' where id = $1`, [bhima]))).toBe('23514');
      expect(await code(db.as(bhima, `update profiles set marital_status = 'Complicated' where id = $1`, [bhima]))).toBe('23514');
      expect(await code(db.as(bhima, `update profiles set website = 'https://lotus.example' where id = $1`, [bhima]))).toBe('ok');
    });
    it('only admins verify members', async () => {
      expect(await code(db.as(bhima, `select set_profile_verified($1, true)`, [bhima]))).toBe('42501');
      await db.as(admin, `select set_profile_verified($1, true)`, [chitra]);
      expect((await db.admin(`select is_verified from profiles where id = $1`, [chitra])).rows[0].is_verified).toBe(true);
    });
    it('avatars must be the member’s own upload', async () => {
      const foreign = await uploaded(db, 'avatars', `${asha}/a.jpg`);
      expect(await code(db.as(bhima, `update profiles set avatar_url = $2 where id = $1`, [bhima, foreign]))).toBe('23514');
      const own = await uploaded(db, 'avatars', `${bhima}/b.jpg`);
      expect(await code(db.as(bhima, `update profiles set avatar_url = $2 where id = $1`, [bhima, own]))).toBe('ok');
      const missing = `https://lotus-test.supabase.co/storage/v1/object/public/avatars/${bhima}/never-uploaded.jpg`;
      expect(await code(db.as(bhima, `update profiles set avatar_url = $2 where id = $1`, [bhima, missing]))).toBe('23514');
    });
  });

  describe('posts: ownership, audience, moderation', () => {
    it('only approved creators publish, and only as themselves', async () => {
      expect(await code(post('Hare Krishna'))).toBe('ok');
      expect(await code(db.as(bhima, `insert into posts (author_id, content) values ($1, 'hi')`, [bhima]))).toBe('42501');
      expect(await code(db.as(asha, `insert into posts (author_id, content) values ($1, 'as Bhima')`, [bhima]))).toBe('42501');
    });
    it('others cannot edit or delete a post', async () => {
      const id = await post('Mine');
      expect((await db.as(bhima, `update posts set content = 'x' where id = $1`, [id])).rowCount).toBe(0);
      expect((await db.as(bhima, `delete from posts where id = $1`, [id])).rowCount).toBe(0);
      expect((await db.as(asha, `update posts set content = 'Edited' where id = $1 returning edited_at`, [id])).rows[0].edited_at).not.toBeNull();
      expect(await code(db.as(asha, `update posts set author_id = $2 where id = $1`, [id, bhima]))).toBe('42501');
    });
    it('rejects empty posts and photos that were not uploaded by the author', async () => {
      expect(await code(post('  '))).toBe('23514');
      const other = await uploaded(db, 'post-images', `${bhima}/p.jpg`);
      expect(await code(post('photo', 'public', [other]))).toBe('23514');
      const mine = await uploaded(db, 'post-images', `${asha}/p.jpg`);
      expect(await code(post('photo', 'public', [mine]))).toBe('ok');
      expect(await code(post('photo', 'public', ['https://evil.example/storage/v1/object/public/post-images/x.jpg']))).toBe('23514');
    });
    it('friends-only and only-me posts reach the right people', async () => {
      const friends = await post('For friends', 'friends');
      const onlyMe = await post('Diary', 'only_me');
      const sees = async (uid: string, id: string) => (await db.as(uid, `select 1 from post_feed where id = $1`, [id])).rowCount;
      expect(await sees(bhima, friends)).toBe(0);
      await db.as(bhima, `insert into friendships (requester_id, addressee_id) values ($1, $2)`, [bhima, asha]);
      expect(await sees(bhima, friends)).toBe(0); // request not accepted yet
      await db.as(asha, `update friendships set accepted = true where requester_id = $1 and addressee_id = $2`, [bhima, asha]);
      expect(await sees(bhima, friends)).toBe(1);
      expect(await sees(chitra, friends)).toBe(0);
      expect(await sees(bhima, onlyMe)).toBe(0);
      expect(await sees(asha, onlyMe)).toBe(1);
    });
    it('moderator-hidden posts disappear for others but stay visible to the author', async () => {
      const id = await post('Spam?');
      expect(await code(db.as(bhima, `select moderate_content('post', $1, 'hide', 'test')`, [id]))).toBe('42501');
      await db.as(admin, `select moderate_content('post', $1, 'hide', 'test')`, [id]);
      expect((await db.as(bhima, `select 1 from post_feed where id = $1`, [id])).rowCount).toBe(0);
      expect((await db.as(asha, `select is_hidden from post_feed where id = $1`, [id])).rows[0].is_hidden).toBe(true);
      // The author cannot un-hide it.
      await db.as(asha, `update posts set hidden_at = null where id = $1`, [id]);
      expect((await db.admin(`select hidden_at from posts where id = $1`, [id])).rows[0].hidden_at).not.toBeNull();
      const log = await db.as(admin, `select action from admin_audit_log where target_id = $1`, [id]);
      expect(log.rows.map((r) => r.action)).toContain('moderation.hide');
      expect((await db.as(bhima, `select * from admin_audit_log`)).rowCount).toBe(0);
    });
    it('rate-limits posting', async () => {
      await db.admin(`delete from posts where author_id = $1`, [chitra]);
      await db.admin(`insert into admin_users (user_id) values ($1) on conflict do nothing`, [chitra]);
      await db.admin(`delete from admin_users where user_id = $1`, [chitra]);
      await db.admin(
        `insert into creator_applications (user_id, country, state_city, spiritual_interests, content_categories, content_sources, declarations_accepted, accuracy_confirmed)
         values ($1, 'India', 'Delhi', '{Bhakti Yoga}', '{Articles}', '{Original Content}', true, true)`,
        [chitra],
      );
      await db.admin(`update creator_applications set status = 'approved' where user_id = $1`, [chitra]);
      for (let i = 0; i < 20; i++) await db.as(chitra, `insert into posts (author_id, content) values ($1, $2)`, [chitra, `post ${i}`]);
      expect(await code(db.as(chitra, `insert into posts (author_id, content) values ($1, 'one too many')`, [chitra]))).toBe('PT429');
    });
  });

  describe('reactions, shares and comments', () => {
    it('keeps one reaction per member and returns consistent counts', async () => {
      const id = await post('React to me');
      await db.as(bhima, `select set_post_reaction($1, 'namaste')`, [id]);
      await db.as(bhima, `select set_post_reaction($1, 'namaste')`, [id]);
      const counts = (await db.as(bhima, `select set_post_reaction($1, 'lotus') as c`, [id])).rows[0].c;
      expect(counts).toEqual({ lotus: 1 });
      expect(await code(db.as(bhima, `insert into post_reactions (post_id, user_id, type) values ($1, $2, 'like')`, [id, bhima]))).toBe('23505');
      expect(await code(db.as(bhima, `select set_post_reaction($1, 'angry')`, [id]))).toBe('22023');
      expect(await code(db.as(chitra, `insert into post_reactions (post_id, user_id, type) values ($1, $2, 'like')`, [id, bhima]))).toBe('42501');
      expect((await db.as(chitra, `select set_post_reaction($1, null) as c`, [id])).rows[0].c).toEqual({ lotus: 1 });
      const feed = await db.as(chitra, `select reaction_counts from post_feed where id = $1`, [id]);
      expect(feed.rows[0].reaction_counts).toEqual({ lotus: 1 });
    });
    it('cannot react to a post the member cannot see', async () => {
      const id = await post('secret', 'only_me');
      expect(await code(db.as(bhima, `select set_post_reaction($1, 'like')`, [id]))).toBe('P0002');
    });
    it('counts a share once per member', async () => {
      const id = await post('Share me');
      await db.as(bhima, `select record_post_share($1)`, [id]);
      const n = (await db.as(bhima, `select record_post_share($1) as n`, [id])).rows[0].n;
      expect(n).toBe(1);
    });
    it('comment permissions: author edits, post owner moderates, others cannot', async () => {
      const id = await post('Discuss');
      const c = (await db.as(bhima, `insert into post_comments (post_id, author_id, content) values ($1, $2, 'Jaya!') returning id`, [id, bhima])).rows[0].id;
      expect((await db.as(chitra, `update post_comments set content = 'x' where id = $1`, [c])).rowCount).toBe(0);
      expect((await db.as(chitra, `delete from post_comments where id = $1`, [c])).rowCount).toBe(0);
      expect((await db.as(bhima, `update post_comments set content = 'Jaya Jaya!' where id = $1 returning updated_at`, [c])).rows[0].updated_at).not.toBeNull();
      expect(await code(db.as(chitra, `insert into post_comments (post_id, author_id, content) values ($1, $2, 'as Bhima')`, [id, bhima]))).toBe('42501');
      // Replies stay one level deep.
      const r1 = (await db.as(chitra, `insert into post_comments (post_id, author_id, content, parent_id) values ($1, $2, 'reply', $3) returning id`, [id, chitra, c])).rows[0].id;
      const r2 = (await db.as(bhima, `insert into post_comments (post_id, author_id, content, parent_id) values ($1, $2, 'reply 2', $3) returning parent_id`, [id, bhima, r1])).rows[0];
      expect(r2.parent_id).toBe(c);
      // The post owner may remove comments on their post.
      expect((await db.as(asha, `delete from post_comments where id = $1`, [r1])).rowCount).toBe(1);
    });
    it('cannot comment on a hidden audience post', async () => {
      const id = await post('friends only', 'friends');
      expect(await code(db.as(chitra, `insert into post_comments (post_id, author_id, content) values ($1, $2, 'hi')`, [id, chitra]))).toBe('42501');
    });
    it('notifies the post owner, honours preferences, and keeps notifications private', async () => {
      const id = await post('Notify me');
      await db.as(bhima, `insert into post_comments (post_id, author_id, content) values ($1, $2, 'Nice')`, [id, bhima]);
      const mine = await db.as(asha, `select type, actor_id from notifications where post_id = $1`, [id]);
      expect(mine.rows).toEqual([{ type: 'comment', actor_id: bhima }]);
      expect((await db.as(bhima, `select * from notifications where user_id = $1`, [asha])).rowCount).toBe(0);
      expect(await code(db.as(asha, `update notifications set text = 'changed' where post_id = $1`, [id]))).toBe('42501');
      expect(await code(db.as(bhima, `insert into notifications (user_id, actor_id, text) values ($1, $2, 'fake')`, [asha, chitra]))).toBe('42501');
      await db.as(asha, `insert into user_settings (user_id, notify_comments) values ($1, false)`, [asha]);
      await db.as(chitra, `insert into post_comments (post_id, author_id, content) values ($1, $2, 'Quiet')`, [id, chitra]);
      expect((await db.as(asha, `select 1 from notifications where post_id = $1`, [id])).rowCount).toBe(1);
    });
  });

  describe('stories', () => {
    it('only approved creators (and admins) can add a story', async () => {
      const url = await uploaded(db, 'stories', `${bhima}/no.jpg`);
      expect(await code(db.as(bhima, `insert into stories (user_id, image_url) values ($1, $2)`, [bhima, url]))).toBe('42501');
      const adminUrl = await uploaded(db, 'stories', `${admin}/a.jpg`);
      const own = await db.as(admin, `insert into stories (user_id, image_url) values ($1, $2) returning id`, [admin, adminUrl]);
      await db.as(admin, `delete from stories where id = $1`, [own.rows[0].id]);
    });
    it('the server sets the 24-hour expiry and expired stories disappear for others', async () => {
      const url = await uploaded(db, 'stories', `${asha}/s.jpg`);
      const s = (
        await db.as(asha, `insert into stories (user_id, image_url, expires_at) values ($1, $2, now() + interval '30 days') returning id, extract(epoch from expires_at - created_at)::int / 3600 as life`, [asha, url])
      ).rows[0];
      expect(s.life).toBe(24);
      await db.as(chitra, `insert into story_views (story_id, viewer_id) values ($1, $2)`, [s.id, chitra]);
      expect((await db.as(asha, `select viewer_id from story_views where story_id = $1`, [s.id])).rows).toEqual([{ viewer_id: chitra }]);
      expect((await db.as(bhima, `select * from story_views where story_id = $1`, [s.id])).rowCount).toBe(0);
      await db.admin(`update stories set expires_at = now() - interval '2 hours' where id = $1`, [s.id]);
      expect((await db.as(chitra, `select 1 from stories where id = $1`, [s.id])).rowCount).toBe(0);
      expect((await db.as(asha, `select 1 from stories where id = $1`, [s.id])).rowCount).toBe(1);
    });
    it('cleanup is only for the server (service role)', async () => {
      expect(await code(db.as(asha, `select * from purge_expired_stories()`))).toBe('42501');
      const purged = await db.admin(`select * from purge_expired_stories()`);
      expect(purged.rows.some((r) => r.path === `${asha}/s.jpg`)).toBe(true);
      expect(await code(db.as(asha, `select * from list_orphaned_media('stories')`))).toBe('42501');
      await db.admin(`update storage.objects set created_at = now() - interval '2 days' where bucket_id = 'stories'`);
      const orphans = await db.admin(`select * from list_orphaned_media('stories')`);
      expect(orphans.rows.map((r) => r.path)).toContain(`${asha}/s.jpg`);
    });
  });

  describe('communities', () => {
    let community: string;
    it('admins create; the creator becomes community admin', async () => {
      expect(await code(db.as(bhima, `insert into communities (name) values ('Not allowed')`))).toBe('42501');
      community = (await db.as(admin, `insert into communities (name, description) values ('Kirtan Lovers', 'Sing') returning id`)).rows[0].id;
      const role = await db.admin(`select role from community_members where community_id = $1 and user_id = $2`, [community, admin]);
      expect(role.rows[0].role).toBe('admin');
    });
    it('members join only as plain members and only as themselves', async () => {
      await db.as(bhima, `insert into community_members (community_id, user_id, role) values ($1, $2, 'admin')`, [community, bhima]);
      expect((await db.admin(`select role from community_members where community_id = $1 and user_id = $2`, [community, bhima])).rows[0].role).toBe('member');
      expect(await code(db.as(bhima, `insert into community_members (community_id, user_id) values ($1, $2)`, [community, chitra]))).toBe('42501');
      expect((await db.as(bhima, `update community_members set role = 'admin' where user_id = $1`, [bhima])).rowCount).toBe(0);
    });
    it('only members post; moderators remove posts', async () => {
      expect(await code(db.as(chitra, `insert into community_posts (community_id, author_id, content) values ($1, $2, 'hi')`, [community, chitra]))).toBe('42501');
      const p = (await db.as(bhima, `insert into community_posts (community_id, author_id, content) values ($1, $2, 'Hare Krishna') returning id`, [community, bhima])).rows[0].id;
      await db.as(chitra, `insert into community_members (community_id, user_id) values ($1, $2)`, [community, chitra]);
      expect((await db.as(chitra, `delete from community_posts where id = $1`, [p])).rowCount).toBe(0);
      expect(await code(db.as(bhima, `select set_community_role($1, $2, 'moderator')`, [community, chitra]))).toBe('42501');
      await db.as(admin, `select set_community_role($1, $2, 'moderator')`, [community, chitra]);
      expect((await db.as(chitra, `delete from community_posts where id = $1`, [p])).rowCount).toBe(1);
    });
    it('sub-communities are at most two levels deep', async () => {
      const child = (await db.as(admin, `insert into communities (name, parent_id) values ('Kirtan Mayapur', $1) returning id`, [community])).rows[0].id;
      expect(await code(db.as(admin, `insert into communities (name, parent_id) values ('Too deep', $1)`, [child]))).toBe('23514');
    });
  });

  describe('events', () => {
    it('one RSVP per member, with counts', async () => {
      const e = (await db.as(admin, `insert into events (title, starts_at) values ('Gaura Purnima', now() + interval '3 days') returning id`)).rows[0].id;
      await db.as(bhima, `select set_event_rsvp($1, 'interested')`, [e]);
      const r = (await db.as(bhima, `select set_event_rsvp($1, 'going') as r`, [e])).rows[0].r;
      expect(r).toEqual({ going: 1, interested: 0, mine: 'going' });
      expect(await code(db.as(chitra, `insert into event_rsvps (event_id, user_id, status) values ($1, $2, 'going')`, [e, bhima]))).toBe('42501');
      expect(await code(db.as(bhima, `insert into events (title, starts_at) values ('mine', now())`))).toBe('42501');
    });
  });

  describe('marketplace', () => {
    it('sellers own their listings; moderation sticks', async () => {
      await db.admin(`insert into market_sellers (user_id) values ($1) on conflict do nothing`, [bhima]);
      const l = (await db.as(bhima, `insert into market_listings (seller_id, title, price) values ($1, 'Tulasi mala', 250) returning id`, [bhima])).rows[0].id;
      expect((await db.as(chitra, `update market_listings set price = 1 where id = $1`, [l])).rowCount).toBe(0);
      expect(await code(db.as(bhima, `update market_listings set seller_id = $2 where id = $1`, [l, chitra]))).toBe('42501');
      expect(await code(db.as(bhima, `update market_listings set category_id = 'no-such' where id = $1`, [l]))).toBe('23514');
      await db.as(admin, `select moderate_content('listing', $1, 'hide')`, [l]);
      expect(await code(db.as(bhima, `update market_listings set status = 'active' where id = $1`, [l]))).toBe('42501');
      expect((await db.as(chitra, `select 1 from market_listings where id = $1`, [l])).rowCount).toBe(0);
    });
  });

  describe('messaging isolation', () => {
    let conv: string;
    it('only participants read or write a conversation', async () => {
      conv = (await db.as(asha, `select start_direct_conversation($1) as c`, [bhima])).rows[0].c;
      const again = (await db.as(bhima, `select start_direct_conversation($1) as c`, [asha])).rows[0].c;
      expect(again).toBe(conv);
      await db.as(asha, `insert into messages (conversation_id, sender_id, body) values ($1, $2, 'Hare Krishna')`, [conv, asha]);
      expect((await db.as(chitra, `select * from messages where conversation_id = $1`, [conv])).rowCount).toBe(0);
      expect((await db.as(chitra, `select * from conversation_members where conversation_id = $1`, [conv])).rowCount).toBe(0);
      expect(await code(db.as(chitra, `insert into messages (conversation_id, sender_id, body) values ($1, $2, 'hi')`, [conv, chitra]))).toBe('42501');
      expect(await code(db.as(bhima, `insert into messages (conversation_id, sender_id, body) values ($1, $2, 'spoof')`, [conv, asha]))).toBe('42501');
      expect((await db.as(bhima, `select body from messages where conversation_id = $1`, [conv])).rows[0].body).toBe('Hare Krishna');
    });
    it('attachments are private to the conversation', async () => {
      await db.as(asha, `insert into storage.objects (bucket_id, name, owner) values ('message-attachments', $1, $2)`, [`${conv}/${asha}/pic.jpg`, asha]);
      expect(await code(db.as(chitra, `insert into storage.objects (bucket_id, name) values ('message-attachments', $1)`, [`${conv}/${chitra}/x.jpg`]))).toBe('42501');
      expect((await db.as(chitra, `select * from storage.objects where bucket_id = 'message-attachments'`)).rowCount).toBe(0);
      expect((await db.as(bhima, `select * from storage.objects where bucket_id = 'message-attachments'`)).rowCount).toBe(1);
      expect(await code(db.as(asha, `insert into messages (conversation_id, sender_id, image_url) values ($1, $2, $3)`, [conv, asha, `message-attachments/${conv}/${asha}/pic.jpg`]))).toBe('ok');
      expect(await code(db.as(bhima, `insert into messages (conversation_id, sender_id, image_url) values ($1, $2, $3)`, [conv, bhima, `message-attachments/${conv}/${asha}/pic.jpg`]))).toBe('23514');
    });
    it('blocking stops messages, friend requests and visibility', async () => {
      await db.as(bhima, `insert into user_blocks (blocker_id, blocked_id) values ($1, $2)`, [bhima, asha]);
      expect(await code(db.as(asha, `insert into messages (conversation_id, sender_id, body) values ($1, $2, 'hello?')`, [conv, asha]))).toBe('42501');
      expect(await code(db.as(asha, `select start_direct_conversation($1)`, [bhima]))).toBe('42501');
      expect(await code(db.as(asha, `insert into friendships (requester_id, addressee_id) values ($1, $2)`, [asha, bhima]))).toBe('42501');
      const id = await post('after block');
      expect((await db.as(bhima, `select 1 from post_feed where id = $1`, [id])).rowCount).toBe(0);
      expect((await db.admin(`select 1 from friendships where $1 in (requester_id, addressee_id) and $2 in (requester_id, addressee_id)`, [asha, bhima])).rowCount).toBe(0);
      await db.as(bhima, `delete from user_blocks where blocker_id = $1`, [bhima]);
    });
    it('"friends only" messaging preference is enforced', async () => {
      await db.as(chitra, `insert into user_settings (user_id, allow_messages_from) values ($1, 'friends')`, [chitra]);
      expect(await code(db.as(bhima, `select start_direct_conversation($1)`, [chitra]))).toBe('42501');
    });
  });

  describe('storage uploads', () => {
    it('members upload only into their own folder, with allowed file types', async () => {
      expect(await code(db.as(bhima, `insert into storage.objects (bucket_id, name) values ('post-images', $1)`, [`${asha}/x.jpg`]))).toBe('42501');
      expect(await code(db.as(bhima, `insert into storage.objects (bucket_id, name) values ('post-images', $1)`, [`${bhima}/x.html`]))).toBe('42501');
      expect(await code(db.as(bhima, `insert into storage.objects (bucket_id, name) values ('reels', $1)`, [`${bhima}/x.jpg`]))).toBe('42501');
      expect(await code(db.as(bhima, `insert into storage.objects (bucket_id, name) values ('post-images', $1)`, [`${bhima}/ok.webp`]))).toBe('ok');
      expect((await db.as(chitra, `delete from storage.objects where name = $1`, [`${bhima}/ok.webp`])).rowCount).toBe(0);
    });
    it('bucket limits are set', async () => {
      const b = await db.admin(`select id, public, file_size_limit from storage.buckets where id in ('message-attachments', 'reels') order by id`);
      expect(b.rows).toEqual([
        { id: 'message-attachments', public: false, file_size_limit: '8388608' },
        { id: 'reels', public: true, file_size_limit: '52428800' },
      ]);
    });
  });

  describe('reports and admin', () => {
    it('members report what they can see; admins resolve; audit trail kept', async () => {
      const id = await post('Report me');
      const rep = (await db.as(bhima, `insert into content_reports (reporter_id, target_type, target_id, reason) values ($1, 'post', $2, 'spam') returning id, snapshot, status`, [bhima, id])).rows[0];
      expect(rep.snapshot.text).toBe('Report me');
      expect(rep.status).toBe('open');
      expect(await code(db.as(bhima, `insert into content_reports (reporter_id, target_type, target_id, reason) values ($1, 'post', $2, 'spam')`, [bhima, id]))).toBe('23505');
      const secret = await post('secret', 'only_me');
      expect(await code(db.as(bhima, `insert into content_reports (reporter_id, target_type, target_id, reason) values ($1, 'post', $2, 'spam')`, [bhima, secret]))).toBe('P0002');
      expect((await db.as(chitra, `select * from content_reports`)).rowCount).toBe(0);
      expect(await code(db.as(bhima, `select resolve_report($1, 'dismissed')`, [rep.id]))).toBe('42501');
      expect((await db.as(bhima, `update content_reports set status = 'dismissed' where id = $1`, [rep.id]).catch(() => ({ rowCount: -1 }))).rowCount).not.toBe(1);
      await db.as(admin, `select resolve_report($1, 'actioned', 'hide', 'spam link')`, [rep.id]);
      expect((await db.admin(`select hidden_at from posts where id = $1`, [id])).rows[0].hidden_at).not.toBeNull();
      const audit = await db.as(admin, `select action from admin_audit_log where target_id in ($1, $2) order by id`, [id, rep.id]);
      expect(audit.rows.map((r) => r.action)).toEqual(['moderation.hide', 'report.actioned']);
      const told = await db.as(bhima, `select type from notifications where type = 'moderation'`);
      expect(told.rowCount).toBe(1);
    });
    it('announcements: only live ones reach members, only admins write', async () => {
      await db.as(admin, `insert into announcements (title, active) values ('Off', false)`);
      await db.as(admin, `insert into announcements (title, starts_at) values ('Later', now() + interval '1 day')`);
      await db.as(admin, `insert into announcements (title, pinned) values ('Live', true)`);
      expect((await db.as(bhima, `select title from current_announcement()`)).rows).toEqual([{ title: 'Live' }]);
      expect((await db.as(bhima, `select title from announcements order by title`)).rows).toEqual([{ title: 'Live' }]);
      expect(await code(db.as(bhima, `insert into announcements (title) values ('mine')`))).toBe('42501');
      expect(await code(db.as(admin, `insert into announcements (title, link_url) values ('bad', 'javascript:alert(1)')`))).toBe('23514');
    });
    it('daily practice is private', async () => {
      await db.as(bhima, `insert into daily_activity (user_id, day, chant_rounds) values ($1, current_date, 16)`, [bhima]);
      expect((await db.as(chitra, `select * from daily_activity where user_id = $1`, [bhima])).rowCount).toBe(0);
      expect(await code(db.as(bhima, `insert into daily_activity (user_id, day, chant_rounds) values ($1, current_date - 1, 5000)`, [bhima]))).toBe('23514');
    });
    it('feedback is private to the sender and admins', async () => {
      await db.as(bhima, `insert into feedback (user_id, category, rating, message) values ($1, 'idea', 5, 'Add japa timer')`, [bhima]);
      expect((await db.as(chitra, `select * from feedback`)).rowCount).toBe(0);
      expect((await db.as(admin, `select * from feedback`)).rowCount).toBe(1);
    });
    it('badges are awarded by admins only', async () => {
      expect(await code(db.as(bhima, `insert into user_badges (user_id, name) values ($1, 'Self-made')`, [bhima]))).toBe('42501');
      expect(await code(db.as(admin, `insert into user_badges (user_id, name) values ($1, '108 rounds')`, [bhima]))).toBe('ok');
    });
  });

  describe('older schemas with contact columns on profiles', () => {
    it('hides phone and birth date from other members after the migration re-runs', async () => {
      await db.admin(`alter table profiles add column if not exists mobile text`);
      await db.admin(`update profiles set mobile = '+91 99999 00000' where id = $1`, [asha]);
      const { readFileSync } = await import('node:fs');
      const path = await import('node:path');
      await db.admin(readFileSync(path.resolve(__dirname, '../../supabase/migrations/20261203000000_backend_core.sql'), 'utf8'));
      expect(await code(db.as(bhima, `select mobile from profiles where id = $1`, [asha]))).toBe('42501');
      expect((await db.as(asha, `select get_present_address($1) as a`, [asha])).rows[0].a).toContain('Mayapur');
      expect((await db.as(asha, `select mobile from profile_private where id = $1`, [asha])).rows[0].mobile).toBe('+91 99999 00000');
    });
  });

  describe('admin members list (final integration)', () => {
    it('admins can list and search members, with private email', async () => {
      const all = await db.as(admin, `select * from admin_list_members('', 50, 0)`);
      expect(all.rows.length).toBeGreaterThanOrEqual(4);
      const r = await db.as(admin, `select * from admin_list_members('asha', 10, 0)`);
      expect(r.rows).toHaveLength(1);
      expect(r.rows[0].email).toMatch(/^asha.*@example\.test$/); // the email-change test ran earlier
      expect(r.rows[0].creator_status).toBe('approved');
      expect((await db.as(admin, `select is_admin from admin_list_members('admin', 10, 0)`)).rows[0].is_admin).toBe(true);
    });
    it('search text is literal, not a LIKE pattern', async () => {
      expect((await db.as(admin, `select * from admin_list_members('%', 10, 0)`)).rows).toHaveLength(0);
    });
    it('members and visitors cannot list members', async () => {
      expect(await code(db.as(bhima, `select * from admin_list_members('', 10, 0)`))).toBe('42501');
      expect(await code(db.as(null, `select * from admin_list_members('', 10, 0)`))).toBe('42501');
    });
    it('members still cannot make themselves admin', async () => {
      expect(await code(db.as(bhima, `insert into admin_users (user_id) values ($1)`, [bhima]))).toBe('42501');
    });
    it('only admins award courses and badges', async () => {
      expect(await code(db.as(bhima, `insert into user_badges (user_id, name) values ($1, 'Self-made')`, [bhima]))).toBe('42501');
      await db.as(admin, `insert into user_courses (user_id, title, provider, progress) values ($1, 'Bhagavad Gita 101', 'LOTUS', 10)`, [bhima]);
      await db.as(admin, `insert into user_badges (user_id, name, description) values ($1, 'Seva Star', 'Helped at the festival')`, [bhima]);
      expect((await db.as(bhima, `select title from user_courses where user_id = $1`, [bhima])).rows[0].title).toBe('Bhagavad Gita 101');
      // Courses and badges are private to the member (file 13).
      expect((await db.as(chitra, `select title from user_courses where user_id = $1`, [bhima])).rowCount).toBe(0);
      expect((await db.as(chitra, `select name from user_badges where user_id = $1`, [bhima])).rowCount).toBe(0);
    });
  });

  if (setup === 'fresh')
    it('fresh project: sign-up details go to the owner-only profile_private, usernames are unique', async () => {
      const ids: string[] = [];
      for (const n of [1, 2]) {
        const r = await db.admin(
          `insert into auth.users (email, email_confirmed_at, raw_user_meta_data) values ($1, now(), $2) returning id`,
          [`same.name+${n}@other${n}.test`, JSON.stringify({ full_name: 'Same Name', mobile: '+91 90000 0000' + n, birth_date: '1990-02-03', gender: 'Female', country: 'India', address: 'Vrindavan', hometown: 'Puri', accepted_rules_at: new Date().toISOString() })],
        );
        ids.push(r.rows[0].id);
      }
      const names = (await db.admin(`select username from profiles where id = any($1)`, [ids])).rows.map((x) => x.username);
      expect(new Set(names).size).toBe(2);
      for (const u of names) expect(u).toMatch(/^[a-z0-9._]{3,30}$/);
      const own = await db.as(ids[0], `select mobile, birth_date, hometown, accepted_rules_at from profile_private where id = $1`, [ids[0]]);
      expect(own.rows[0].mobile).toBe('+91 90000 00001');
      expect(own.rows[0].hometown).toBe('Puri');
      expect(own.rows[0].accepted_rules_at).not.toBeNull();
      expect((await db.as(ids[1], `select * from profile_private where id = $1`, [ids[0]])).rows).toHaveLength(0);
      // The sign-up address goes to the owner-only row too, not the member-readable profiles row.
      expect((await db.as(ids[1], `select location from profiles where id = $1`, [ids[0]])).rows[0].location).toBe('');
      expect((await db.as(ids[0], `select present_address from profile_private where id = $1`, [ids[0]])).rows[0].present_address).toBe('Vrindavan');
    });
});
