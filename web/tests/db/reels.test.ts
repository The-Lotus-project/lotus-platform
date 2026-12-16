/**
 * 16 Dec 2026 update (file 14, 20261216000000_reels_social.sql):
 * reel reactions, comments on reels, Saved reels and mixed audio.
 * Every case runs as a real database role, like requests from the browser.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { code, createDb, PG_URL, uploaded, type Db } from './harness';

const run = PG_URL ? describe : describe.skip;

run.each(['production', 'existing', 'fresh'] as const)('LOTUS reels reactions, comments and saves (database, %s project)', (setup) => {
  let db: Db;
  let admin: string;
  let creator: string;
  let viewer: string;
  let other: string;
  let reel: string;

  beforeAll(async () => {
    db = await createDb('reels', setup);
    admin = await db.member('radmin');
    creator = await db.member('rcreator');
    viewer = await db.member('rviewer');
    other = await db.member('rother');
    await db.admin(`insert into admin_users (user_id) values ($1)`, [admin]);
    await db.as(
      creator,
      `insert into creator_applications (user_id, country, state_city, spiritual_interests, content_categories, content_sources, declarations_accepted, accuracy_confirmed)
       values ($1, 'India', 'Mayapur', '{Bhakti Yoga}', '{Articles}', '{Original Content}', true, true)`,
      [creator],
    );
    const video = await uploaded(db, 'reels', `${creator}/r1.mp4`);
    reel = String((await db.as(creator, `insert into reels (author_id, video_url, caption, audio_mixed) values ($1, $2, 'Kirtan', true) returning id`, [creator, video])).rows[0].id);
  });

  afterAll(async () => {
    await db?.close();
  });

  it('a member reacts with one of the six reactions and can change it', async () => {
    expect(await code(db.as(viewer, `insert into reel_likes (reel_id, user_id, type) values ($1, $2, 'om')`, [reel, viewer]))).toBe('ok');
    expect(
      await code(db.as(viewer, `insert into reel_likes (reel_id, user_id, type) values ($1, $2, 'lotus') on conflict (reel_id, user_id) do update set type = excluded.type`, [reel, viewer])),
    ).toBe('ok');
    expect((await db.as(viewer, `select type from reel_likes where reel_id = $1 and user_id = $2`, [reel, viewer])).rows[0].type).toBe('lotus');
    expect(await code(db.as(other, `insert into reel_likes (reel_id, user_id, type) values ($1, $2, 'angry')`, [reel, other]))).toBe('23514');
    // Nobody changes someone else's reaction.
    await db.as(other, `update reel_likes set type = 'wow' where user_id = $1`, [viewer]);
    expect((await db.as(viewer, `select type from reel_likes where reel_id = $1 and user_id = $2`, [reel, viewer])).rows[0].type).toBe('lotus');
    // An older "like" without a type is the reaction "like".
    expect(await code(db.as(other, `insert into reel_likes (reel_id, user_id) values ($1, $2)`, [reel, other]))).toBe('ok');
    expect((await db.as(other, `select type from reel_likes where reel_id = $1 and user_id = $2`, [reel, other])).rows[0].type).toBe('like');
  });

  it('members comment; the commenter, the reel author and admins can delete', async () => {
    const c1 = String((await db.as(viewer, `insert into reel_comments (reel_id, author_id, body) values ($1, $2, '  Hare Krishna  ') returning id, body`, [reel, viewer])).rows[0].id);
    expect((await db.as(other, `select body from reel_comments where id = $1`, [c1])).rows[0].body).toBe('Hare Krishna');
    expect(await code(db.as(viewer, `insert into reel_comments (reel_id, author_id, body) values ($1, $2, 'as someone else')`, [reel, other]))).toBe('42501');
    expect(await code(db.as(viewer, `insert into reel_comments (reel_id, author_id, body) values ($1, $2, '   ')`, [reel, viewer]))).toBe('23514');
    // Another member cannot delete it…
    await db.as(other, `delete from reel_comments where id = $1`, [c1]);
    expect((await db.admin(`select count(*)::int n from reel_comments where id = $1`, [c1])).rows[0].n).toBe(1);
    // …the reel's author can.
    await db.as(creator, `delete from reel_comments where id = $1`, [c1]);
    expect((await db.admin(`select count(*)::int n from reel_comments where id = $1`, [c1])).rows[0].n).toBe(0);
    const c2 = String((await db.as(other, `insert into reel_comments (reel_id, author_id, body) values ($1, $2, 'Jai') returning id`, [reel, other])).rows[0].id);
    await db.as(admin, `delete from reel_comments where id = $1`, [c2]);
    expect((await db.admin(`select count(*)::int n from reel_comments where id = $1`, [c2])).rows[0].n).toBe(0);
  });

  it('comments on a hidden reel are not seen and cannot be added', async () => {
    const video = await uploaded(db, 'reels', `${creator}/r2.mp4`);
    const hidden = String((await db.as(creator, `insert into reels (author_id, video_url) values ($1, $2) returning id`, [creator, video])).rows[0].id);
    await db.as(viewer, `insert into reel_comments (reel_id, author_id, body) values ($1, $2, 'before')`, [hidden, viewer]);
    await db.admin(`update reels set hidden_at = now() where id = $1`, [hidden]);
    expect((await db.as(other, `select count(*)::int n from reel_comments where reel_id = $1`, [hidden])).rows[0].n).toBe(0);
    expect(await code(db.as(other, `insert into reel_comments (reel_id, author_id, body) values ($1, $2, 'after')`, [hidden, other]))).toBe('42501');
  });

  it('saved reels are private to the member', async () => {
    expect(await code(db.as(viewer, `insert into reel_saves (reel_id, user_id) values ($1, $2)`, [reel, viewer]))).toBe('ok');
    expect((await db.as(viewer, `select count(*)::int n from reel_saves`)).rows[0].n).toBe(1);
    expect((await db.as(other, `select count(*)::int n from reel_saves`)).rows[0].n).toBe(0);
    expect(await code(db.as(other, `insert into reel_saves (reel_id, user_id) values ($1, $2)`, [reel, viewer]))).toBe('42501');
    await db.as(viewer, `delete from reel_saves where reel_id = $1`, [reel]);
    expect((await db.as(viewer, `select count(*)::int n from reel_saves`)).rows[0].n).toBe(0);
  });

  it('the author edits only the caption; mixed audio is kept', async () => {
    expect(await code(db.as(creator, `update reels set caption = 'Evening kirtan' where id = $1`, [reel]))).toBe('ok');
    const r = (await db.as(viewer, `select caption, audio_mixed from reels where id = $1`, [reel])).rows[0];
    expect(r).toEqual({ caption: 'Evening kirtan', audio_mixed: true });
    await db.as(viewer, `update reels set caption = 'not mine' where id = $1`, [reel]);
    expect((await db.as(viewer, `select caption from reels where id = $1`, [reel])).rows[0].caption).toBe('Evening kirtan');
  });

  it('visitors who are not signed in cannot read comments or saves', async () => {
    expect(await code(db.as(null, `select * from reel_comments`))).toBe('42501');
    expect(await code(db.as(null, `select * from reel_saves`))).toBe('42501');
  });
});
