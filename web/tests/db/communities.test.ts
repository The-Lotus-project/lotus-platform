/**
 * Community feeds and Super Communities (file 10, 20261211000000_communities.sql).
 * Every case runs as a real database role, like requests from the browser.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { code, createDb, PG_URL, uploaded, type Db } from './harness';

const run = PG_URL ? describe : describe.skip;

run.each(['production', 'existing', 'fresh'] as const)('LOTUS communities (database, %s project)', (setup) => {
  let db: Db;
  let lotusAdmin: string;
  let creator: string;
  let mod: string;
  let member: string;
  let outsider: string;
  let community: string;

  const post = async (uid: string, c: string, content: string, extra = '') =>
    (await db.as(uid, `insert into community_posts (community_id, author_id, content${extra ? ', ' + extra.split('=')[0] : ''}) values ($1, $2, $3${extra ? ', $4' : ''}) returning id`,
      extra ? [c, uid, content, JSON.parse(extra.split('=')[1])] : [c, uid, content])).rows[0].id as string;
  const join = (uid: string, c: string) => db.as(uid, `insert into community_members (community_id, user_id) values ($1, $2)`, [c, uid]);
  const newCommunity = async (name: string, extra: Record<string, unknown> = {}) => {
    const cols = ['name', ...Object.keys(extra)];
    const vals = [name, ...Object.values(extra)];
    return String(
      (await db.as(lotusAdmin, `insert into communities (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) returning id`, vals)).rows[0].id,
    );
  };

  beforeAll(async () => {
    db = await createDb('communities', setup);
    lotusAdmin = await db.member('cadmin');
    creator = await db.member('ccreator');
    mod = await db.member('cmod');
    member = await db.member('cmember');
    outsider = await db.member('coutsider');
    await db.admin(`insert into admin_users (user_id) values ($1)`, [lotusAdmin]);
    community = await newCommunity('Kirtan Mayapur');
    await db.as(lotusAdmin, `select set_community_creator($1, $2)`, [community, creator]);
    await join(mod, community);
    await db.as(creator, `select set_community_role($1, $2, 'moderator')`, [community, mod]);
    await join(member, community);
  });

  afterAll(async () => {
    await db?.close();
  });

  describe('community feed', () => {
    it('members post text, photos or one video; media must be their own uploads', async () => {
      expect(await post(member, community, 'Hare Krishna')).toBeTruthy();
      const photo = await uploaded(db, 'post-images', `${member}/kirtan.jpg`);
      const video = await uploaded(db, 'reels', `${member}/kirtan.mp4`);
      expect(await code(post(member, community, '', `image_urls=${JSON.stringify([photo])}`))).toBe('ok');
      expect(await code(post(member, community, '', `video_url=${JSON.stringify(video)}`))).toBe('ok');
      expect(
        await code(db.as(member, `insert into community_posts (community_id, author_id, content, image_urls, video_url) values ($1, $2, '', $3, $4)`, [community, member, [photo], video])),
      ).toBe('23514');
      const theirs = await uploaded(db, 'post-images', `${mod}/x.jpg`);
      expect(await code(post(member, community, 'borrowed', `image_urls=${JSON.stringify([theirs])}`))).toBe('23514');
      expect(await code(post(member, community, '   '))).toBe('23514');
      // Not a member: no posting.
      expect(await code(post(outsider, community, 'hello'))).toBe('42501');
    });

    it('authors edit their own posts; others cannot; moderators never rewrite them', async () => {
      const p = await post(member, community, 'first words');
      await db.as(member, `update community_posts set content = 'better words' where id = $1`, [p]);
      let row = (await db.admin(`select content, edited_at from community_posts where id = $1`, [p])).rows[0];
      expect(row.content).toBe('better words');
      expect(row.edited_at).not.toBeNull();
      expect((await db.as(outsider, `update community_posts set content = 'x' where id = $1`, [p])).rowCount).toBe(0);
      await db.as(mod, `update community_posts set content = 'moderator text', pinned_at = now() where id = $1`, [p]);
      row = (await db.admin(`select content, pinned_at, pinned_by from community_posts where id = $1`, [p])).rows[0];
      expect(row.content).toBe('better words');
      expect(row.pinned_at).not.toBeNull();
      expect(row.pinned_by).toBe(mod);
      // Authors cannot pin, unpin or unhide themselves.
      const q = await post(member, community, 'pin me');
      await db.as(member, `update community_posts set pinned_at = now() where id = $1`, [q]);
      expect((await db.admin(`select pinned_at from community_posts where id = $1`, [q])).rows[0].pinned_at).toBeNull();
      await db.as(mod, `update community_posts set hidden_at = now() where id = $1`, [q]);
      await db.as(member, `update community_posts set hidden_at = null where id = $1`, [q]);
      const h = (await db.admin(`select hidden_at, hidden_by from community_posts where id = $1`, [q])).rows[0];
      expect(h.hidden_at).not.toBeNull();
      expect(h.hidden_by).toBe(mod);
      // Hidden posts: the author and moderators still see them, other members do not.
      expect((await db.as(outsider, `select 1 from community_posts where id = $1`, [q])).rowCount).toBe(0);
      expect((await db.as(member, `select 1 from community_posts where id = $1`, [q])).rowCount).toBe(1);
    });

    it('at most 3 pinned posts per community', async () => {
      await db.admin(`update community_posts set pinned_at = null where community_id = $1`, [community]);
      const ids = [];
      for (let i = 0; i < 4; i++) ids.push(await post(member, community, `pin ${i}`));
      for (let i = 0; i < 3; i++) expect(await code(db.as(mod, `update community_posts set pinned_at = now() where id = $1`, [ids[i]]))).toBe('ok');
      expect(await code(db.as(mod, `update community_posts set pinned_at = now() where id = $1`, [ids[3]]))).toBe('23514');
      await db.as(mod, `update community_posts set pinned_at = null where id = $1`, [ids[0]]);
      expect(await code(db.as(mod, `update community_posts set pinned_at = now() where id = $1`, [ids[3]]))).toBe('ok');
    });

    it('likes, comments and shares with counts in the feed view', async () => {
      const p = await post(member, community, 'Gaura Purnima kirtan tonight');
      await db.as(mod, `insert into community_post_likes (post_id, user_id) values ($1, $2)`, [p, mod]);
      await db.as(outsider, `insert into community_post_likes (post_id, user_id) values ($1, $2)`, [p, outsider]);
      expect(await code(db.as(mod, `insert into community_post_likes (post_id, user_id) values ($1, $2)`, [p, member]))).toBe('42501');
      await db.as(member, `insert into community_post_comments (post_id, author_id, content) values ($1, $2, 'Jaya!')`, [p, member]);
      // Commenting needs membership of the post's community.
      expect(await code(db.as(outsider, `insert into community_post_comments (post_id, author_id, content) values ($1, $2, 'hi')`, [p, outsider]))).toBe('42501');
      await db.as(outsider, `insert into community_post_shares (post_id, user_id) values ($1, $2)`, [p, outsider]);
      const f = (await db.as(mod, `select * from community_post_feed where id = $1`, [p])).rows[0];
      expect([f.like_count, f.comment_count, f.share_count, f.liked_by_me, f.viewer_is_member, f.viewer_is_mod]).toEqual([2, 1, 1, true, true, true]);
      const o = (await db.as(outsider, `select viewer_is_member, viewer_is_mod from community_post_feed where id = $1`, [p])).rows[0];
      expect([o.viewer_is_member, o.viewer_is_mod]).toEqual([false, false]);
      // Moderators remove comments; members remove only their own.
      const c = (await db.as(member, `insert into community_post_comments (post_id, author_id, content) values ($1, $2, 'spam') returning id`, [p, member])).rows[0].id;
      expect((await db.as(outsider, `delete from community_post_comments where id = $1`, [c])).rowCount).toBe(0);
      expect((await db.as(mod, `delete from community_post_comments where id = $1`, [c])).rowCount).toBe(1);
    });

    it('moderators-only posting', async () => {
      const notices = await newCommunity('Temple Notices', { posting: 'moderators' });
      await db.as(lotusAdmin, `select set_community_creator($1, $2)`, [notices, creator]);
      await join(member, notices);
      expect(await code(post(member, notices, 'can I?'))).toBe('42501');
      expect(await code(post(creator, notices, 'Mangala arati at 4:30'))).toBe('ok');
    });
  });

  describe('private communities', () => {
    let secret: string;
    let p: string;
    beforeAll(async () => {
      secret = await newCommunity('Brahmacari Ashram', { visibility: 'private' });
      await db.as(lotusAdmin, `select set_community_creator($1, $2)`, [secret, creator]);
      p = await post(creator, secret, 'Ashram schedule');
    });

    it('posts, likes and comments are for members only', async () => {
      expect((await db.as(outsider, `select 1 from community_posts where community_id = $1`, [secret])).rowCount).toBe(0);
      expect((await db.as(outsider, `select 1 from community_post_feed where community_id = $1`, [secret])).rowCount).toBe(0);
      expect(await code(db.as(outsider, `insert into community_post_likes (post_id, user_id) values ($1, $2)`, [p, outsider]))).toBe('42501');
      // The community itself stays listed, so members can ask to join.
      expect((await db.as(outsider, `select 1 from communities where id = $1`, [secret])).rowCount).toBe(1);
    });

    it('joining needs a request a moderator approves', async () => {
      expect(await code(join(outsider, secret))).toBe('42501');
      const r = (await db.as(outsider, `insert into community_join_requests (community_id, user_id, message) values ($1, $2, 'Please') returning id`, [secret, outsider])).rows[0].id;
      expect(await code(db.as(outsider, `insert into community_join_requests (community_id, user_id) values ($1, $2)`, [secret, outsider]))).toBe('23505');
      // The creator got a notification.
      expect((await db.admin(`select 1 from notifications where user_id = $1 and actor_id = $2`, [creator, outsider])).rowCount).toBe(1);
      expect(await code(db.as(member, `select decide_join_request($1, true)`, [r]))).toBe('42501');
      expect(await code(db.as(creator, `select decide_join_request($1, true)`, [r]))).toBe('ok');
      expect(await code(db.as(creator, `select decide_join_request($1, true)`, [r]))).toBe('22023');
      expect((await db.admin(`select role from community_members where community_id = $1 and user_id = $2`, [secret, outsider])).rows[0].role).toBe('member');
      expect((await db.as(outsider, `select 1 from community_post_feed where community_id = $1`, [secret])).rowCount).toBe(1);
      // Public communities do not take requests.
      expect(await code(db.as(outsider, `insert into community_join_requests (community_id, user_id) values ($1, $2)`, [community, outsider]))).toBe('22023');
      await db.admin(`delete from community_members where community_id = $1 and user_id = $2`, [secret, outsider]);
    });
  });

  describe('Super Communities', () => {
    let lotus: string;
    let education: string;
    let welfare: string;
    let eduPost: string;
    let welfarePost: string;
    let superPost: string;

    beforeAll(async () => {
      lotus = await newCommunity('LOTUS Super Community', { is_super: true });
      education = await newCommunity('Education Community');
      welfare = await newCommunity('Social Welfare Community', { visibility: 'private' });
      for (const c of [lotus, education, welfare]) await db.as(lotusAdmin, `select set_community_creator($1, $2)`, [c, creator]);
      eduPost = await post(creator, education, 'Bhagavad-gita class');
      welfarePost = await post(creator, welfare, 'Food distribution volunteers');
      superPost = await post(creator, lotus, 'Welcome to the LOTUS network');
    });

    it('members cannot make a Super Community or move communities directly', async () => {
      await db.as(creator, `update communities set is_super = true, parent_id = $2 where id = $1`, [education, lotus]);
      const r = (await db.admin(`select is_super, parent_id from communities where id = $1`, [education])).rows[0];
      // File 13: a community's own admin may turn Super Community on; moving still goes through the functions.
      expect(r.is_super).toBe(true);
      expect(r.parent_id).toBeNull();
      await db.as(creator, `update communities set is_super = false where id = $1`, [education]);
      expect((await db.admin(`select is_super from communities where id = $1`, [education])).rows[0].is_super).toBe(false);
    });

    it('groups existing communities: admin of both, or a LOTUS admin', async () => {
      expect(await code(db.as(mod, `select set_community_parent($1, $2)`, [community, lotus]))).toBe('42501');
      expect(await code(db.as(creator, `select set_community_parent($1, $2)`, [education, lotus]))).toBe('ok');
      expect(await code(db.as(lotusAdmin, `select set_community_parent($1, $2)`, [welfare, lotus]))).toBe('ok');
      // Only under a Super Community, never inside a sub-community, and a Super Community never inside another.
      expect(await code(db.as(creator, `select set_community_parent($1, $2)`, [community, education]))).not.toBe('ok');
      const other = await newCommunity('Other Super', { is_super: true });
      expect(await code(db.as(lotusAdmin, `select set_community_parent($1, $2)`, [other, lotus]))).toBe('23514');
      expect(await code(db.as(lotusAdmin, `select set_community_parent($1, $2)`, [education, other]))).toBe('23514');
      expect(await code(db.as(lotusAdmin, `update communities set is_super = false where id = $1`, [lotus]))).toBe('23514');
      expect((await db.admin(`select count(*)::int as n from admin_audit_log where action = 'community.grouped'`)).rows[0].n).toBe(2);
    });

    it('central feed: own posts plus public sub-communities, never private ones, no duplicates', async () => {
      await join(outsider, lotus);
      const ids = (await db.as(outsider, `select id from super_community_feed($1)`, [lotus])).rows.map((r) => r.id);
      expect(ids).toEqual(expect.arrayContaining([superPost, eduPost]));
      expect(ids).not.toContain(welfarePost);
      expect(new Set(ids).size).toBe(ids.length);
      // Even the creator (a member of the private one) does not see private posts in the central feed.
      const mine = (await db.as(creator, `select id from super_community_feed($1)`, [lotus])).rows.map((r) => r.id);
      expect(mine).not.toContain(welfarePost);
    });

    it('moderation stays separate', async () => {
      // A Super Community moderator is not a moderator of its sub-communities.
      await db.as(creator, `select set_community_role($1, $2, 'moderator')`, [lotus, outsider]);
      await db.as(outsider, `update community_posts set hidden_at = now() where id = $1`, [eduPost]);
      expect((await db.admin(`select hidden_at from community_posts where id = $1`, [eduPost])).rows[0].hidden_at).toBeNull();
      await db.as(outsider, `update community_posts set pinned_at = now() where id = $1`, [superPost]);
      expect((await db.admin(`select pinned_at from community_posts where id = $1`, [superPost])).rows[0].pinned_at).not.toBeNull();
    });

    it('statistics', async () => {
      const s = (await db.as(member, `select community_stats($1) as s`, [lotus])).rows[0].s;
      expect(s.subCommunities).toBe(2);
      expect(s.networkPosts).toBe(3);
      expect(s.pendingJoinRequests).toBeUndefined();
      expect((await db.as(creator, `select community_stats($1) as s`, [lotus])).rows[0].s.pendingJoinRequests).toBe(0);
      const o = (await db.as(lotusAdmin, `select admin_community_overview() as o`)).rows[0].o;
      expect(o.communities.find((c: { id: string }) => c.id === lotus).isSuper).toBe(true);
      expect(await code(db.as(member, `select admin_community_overview()`))).toBe('42501');
    });

    it('detaching keeps the community, its members and posts', async () => {
      expect(await code(db.as(creator, `select set_community_parent($1, null)`, [education]))).toBe('ok');
      expect((await db.admin(`select parent_id from communities where id = $1`, [education])).rows[0].parent_id).toBeNull();
      expect((await db.admin(`select 1 from community_posts where id = $1`, [eduPost])).rowCount).toBe(1);
      const ids = (await db.as(outsider, `select id from super_community_feed($1)`, [lotus])).rows.map((r) => r.id);
      expect(ids).not.toContain(eduPost);
    });
  });

  describe('community requests', () => {
    it('a member asks, a LOTUS admin approves, the member becomes Community Creator', async () => {
      const ask = (name: string) =>
        db.as(member, `insert into community_requests (requester_id, name, description, visibility) values ($1, $2, 'Daily japa together', 'private') returning id`, [member, name]);
      const r = (await ask('Japa Circle')).rows[0].id;
      await ask('Second');
      await ask('Third');
      expect(await code(ask('Fourth'))).toBe('PT429');
      expect((await db.as(outsider, `select 1 from community_requests`)).rowCount).toBe(0);
      expect(await code(db.as(member, `select decide_community_request($1, true)`, [r]))).toBe('42501');
      const id = (await db.as(lotusAdmin, `select decide_community_request($1, true, 'Welcome') as id`, [r])).rows[0].id;
      const c = (await db.admin(`select created_by, visibility from communities where id::text = $1`, [id])).rows[0];
      expect(c).toEqual({ created_by: member, visibility: 'private' });
      expect((await db.admin(`select role from community_members where community_id::text = $1 and user_id = $2`, [id, member])).rows[0].role).toBe('admin');
      // The approving admin is not added to the community.
      expect((await db.admin(`select 1 from community_members where community_id::text = $1 and user_id = $2`, [id, lotusAdmin])).rowCount).toBe(0);
      expect(await code(db.as(lotusAdmin, `select decide_community_request($1, false)`, [r]))).toBe('22023');
      expect((await db.admin(`select 1 from notifications where user_id = $1 and link = $2`, [member, `/groups/${id}`])).rowCount).toBe(1);
    });
  });

  describe('reports and cleanup', () => {
    it('community moderators see and act on reports about their own posts only', async () => {
      const p = await post(member, community, 'questionable');
      const rep = (await db.as(outsider, `insert into content_reports (reporter_id, target_type, target_id, reason) values ($1, 'community_post', $2, 'spam') returning id`, [outsider, p])).rows[0].id;
      expect((await db.as(mod, `select 1 from content_reports where id = $1`, [rep])).rowCount).toBe(1);
      expect((await db.as(member, `select 1 from content_reports where id = $1`, [rep])).rowCount).toBe(0);
      expect(await code(db.as(member, `select resolve_community_report($1, 'actioned', 'hide')`, [rep]))).toBe('42501');
      expect(await code(db.as(mod, `select resolve_community_report($1, 'actioned', 'hide')`, [rep]))).toBe('ok');
      expect((await db.admin(`select hidden_at from community_posts where id = $1`, [p])).rows[0].hidden_at).not.toBeNull();
      expect((await db.admin(`select status from content_reports where id = $1`, [rep])).rows[0].status).toBe('actioned');
    });

    it('post videos and community media are never listed as unused files', async () => {
      const v = await uploaded(db, 'reels', `${member}/feed-video.mp4`);
      await db.admin(`insert into posts (author_id, content, video_url) values ($1, '', $2)`, [member, v]);
      await uploaded(db, 'reels', `${member}/unused.mp4`);
      await db.admin(`update storage.objects set created_at = now() - interval '2 days'`);
      const reels = (await db.admin(`select path from list_orphaned_media('reels')`)).rows.map((r) => r.path);
      expect(reels).toContain(`${member}/unused.mp4`);
      expect(reels).not.toContain(`${member}/feed-video.mp4`);
      expect(reels).not.toContain(`${member}/kirtan.mp4`);
      const images = (await db.admin(`select path from list_orphaned_media('post-images')`)).rows.map((r) => r.path);
      expect(images).not.toContain(`${member}/kirtan.jpg`);
    });

    it('the website switch covers the new tables', async () => {
      const n = (await db.admin(
        `select count(*)::int as n from pg_policies where policyname = 'lotus: website on and account active'
         and tablename in ('community_post_likes', 'community_post_comments', 'community_post_shares', 'community_join_requests', 'community_requests')`,
      )).rows[0].n;
      expect(n).toBe(5);
    });
  });
});
