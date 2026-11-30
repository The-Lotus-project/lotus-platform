'use client';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { LotusApi } from './api';
import type {
  ActivityItem,
  Certificate,
  Comment,
  Friend,
  FriendStatus,
  Post,
  Profile,
  ProfileSummary,
  ReactionType,
  Skill,
} from './types';

/* Row shapes as stored in Supabase (see supabase/feed_profile_schema.sql). */
type ProfileRow = {
  id: string;
  username: string | null;
  full_name: string;
  avatar_url: string | null;
  cover_url: string | null;
  bio: string;
  role: string;
  location: string;
  website: string;
  is_verified: boolean;
  created_at: string;
};
type FeedRow = {
  id: string;
  author_id: string;
  content: string;
  image_urls: string[];
  created_at: string;
  username: string | null;
  full_name: string;
  avatar_url: string | null;
  is_verified: boolean;
  reaction_counts: Partial<Record<ReactionType, number>>;
  comment_count: number;
  share_count: number;
};
type MiniProfile = Pick<ProfileRow, 'id' | 'username' | 'full_name' | 'avatar_url' | 'is_verified'>;

const MINI = 'id, username, full_name, avatar_url, is_verified';

const toSummary = (r: MiniProfile): ProfileSummary => ({
  id: r.id,
  username: r.username ?? r.id,
  fullName: r.full_name || r.username || 'Member',
  avatarUrl: r.avatar_url,
  isVerified: r.is_verified,
});

const toProfile = (r: ProfileRow): Profile => ({
  ...toSummary(r),
  email: '',
  coverUrl: r.cover_url,
  bio: r.bio,
  role: r.role,
  location: r.location,
  website: r.website,
  joinedAt: r.created_at,
});

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

export function createSupabaseApi(sb: SupabaseClient): LotusApi {
  async function me(): Promise<string> {
    const { data } = await sb.auth.getSession();
    const id = data.session?.user.id;
    if (!id) throw new Error('Please log in again.');
    return id;
  }

  async function withMyReactions(rows: FeedRow[]): Promise<Post[]> {
    if (!rows.length) return [];
    const uid = await me();
    const mine = check(
      await sb.from('post_reactions').select('post_id, type').eq('user_id', uid).in('post_id', rows.map((r) => r.id)),
    ) as { post_id: string; type: ReactionType }[];
    return rows.map((r) => ({
      id: r.id,
      author: toSummary({ id: r.author_id, username: r.username, full_name: r.full_name, avatar_url: r.avatar_url, is_verified: r.is_verified }),
      content: r.content,
      imageUrls: r.image_urls ?? [],
      createdAt: r.created_at,
      reactionCounts: r.reaction_counts ?? {},
      reactionTotal: Object.values(r.reaction_counts ?? {}).reduce((a, b) => a + Number(b ?? 0), 0),
      myReaction: mine.find((m) => m.post_id === r.id)?.type ?? null,
      commentCount: Number(r.comment_count),
      shareCount: Number(r.share_count),
    }));
  }

  async function friendship(a: string, b: string) {
    const rows = check(
      await sb
        .from('friendships')
        .select('requester_id, addressee_id, accepted')
        .or(`and(requester_id.eq.${a},addressee_id.eq.${b}),and(requester_id.eq.${b},addressee_id.eq.${a})`),
    ) as { requester_id: string; addressee_id: string; accepted: boolean }[];
    return rows[0] ?? null;
  }

  const today = () => new Date().toISOString().slice(0, 10);

  const api: LotusApi = {
    mode: 'supabase',

    async getSessionUserId() {
      const { data } = await sb.auth.getSession();
      return data.session?.user.id ?? null;
    },
    async signOut() {
      await sb.auth.signOut();
    },

    async getProfileById(id) {
      const row = check(await sb.from('profiles').select('*').eq('id', id).maybeSingle()) as ProfileRow | null;
      if (!row) return null;
      const profile = toProfile(row);
      // The email is private (profile_private): only the member can read their own.
      const priv = check(await sb.from('profile_private').select('email').eq('id', id).maybeSingle()) as { email: string } | null;
      if (priv) profile.email = priv.email;
      else {
        const { data } = await sb.auth.getUser();
        if (data.user?.id === id) profile.email = data.user.email ?? '';
      }
      return profile;
    },
    async getProfileByUsername(username) {
      const row = check(await sb.from('profiles').select('*').ilike('username', username).maybeSingle()) as ProfileRow | null;
      return row ? toProfile(row) : null;
    },
    async updateProfile(patch) {
      const uid = await me();
      const row: Partial<ProfileRow> = {};
      if (patch.fullName !== undefined) row.full_name = patch.fullName;
      if (patch.username !== undefined) row.username = patch.username;
      if (patch.avatarUrl !== undefined) row.avatar_url = patch.avatarUrl;
      if (patch.coverUrl !== undefined) row.cover_url = patch.coverUrl;
      if (patch.bio !== undefined) row.bio = patch.bio;
      if (patch.role !== undefined) row.role = patch.role;
      if (patch.location !== undefined) row.location = patch.location;
      if (patch.website !== undefined) row.website = patch.website;
      const res = await sb.from('profiles').update(row).eq('id', uid).select('*').single();
      if (res.error?.code === '23505') throw new Error('That username is already taken.');
      check(res);
      const updated = await api.getProfileById(uid);
      if (!updated) throw new Error('Your profile could not be loaded.');
      return updated;
    },
    async uploadImage(bucket, file) {
      const uid = await me();
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
      const path = `${uid}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error } = await sb.storage.from(bucket).upload(path, file, { cacheControl: '3600', upsert: false });
      if (error) throw new Error(error.message);
      return sb.storage.from(bucket).getPublicUrl(path).data.publicUrl;
    },
    async getProfileStats(userId) {
      const uid = await me();
      const [posts, comments, friends, daily] = await Promise.all([
        sb.from('post_feed').select('reaction_counts').eq('author_id', userId),
        sb.from('post_comments').select('id', { count: 'exact', head: true }).eq('author_id', userId),
        sb.from('friendships').select('requester_id', { count: 'exact', head: true }).eq('accepted', true).or(`requester_id.eq.${userId},addressee_id.eq.${userId}`),
        userId === uid
          ? sb.from('daily_activity').select('day, chant_rounds').eq('user_id', uid).order('day', { ascending: false }).limit(366)
          : Promise.resolve({ data: [], error: null }),
      ]);
      const postRows = check(posts) as { reaction_counts: Record<string, number> }[];
      const days = (check(daily) ?? []) as { day: string; chant_rounds: number }[];
      let streak = 0;
      const cursor = new Date();
      for (;;) {
        const key = cursor.toISOString().slice(0, 10);
        const row = days.find((d) => d.day === key);
        if (!row || row.chant_rounds === 0) break;
        streak++;
        cursor.setDate(cursor.getDate() - 1);
      }
      return {
        posts: postRows.length,
        reactionsReceived: postRows.reduce((a, r) => a + Object.values(r.reaction_counts ?? {}).reduce((x, y) => x + Number(y), 0), 0),
        comments: comments.count ?? 0,
        friends: friends.count ?? 0,
        chantRoundsToday: days.find((d) => d.day === today())?.chant_rounds ?? 0,
        chantStreakDays: streak,
      };
    },

    async listFeed({ cursor, limit = 10, authorId }) {
      let q = sb.from('post_feed').select('*').order('created_at', { ascending: false }).limit(limit + 1);
      if (cursor) q = q.lt('created_at', cursor);
      if (authorId) q = q.eq('author_id', authorId);
      const rows = check(await q) as FeedRow[];
      const more = rows.length > limit;
      const page = rows.slice(0, limit);
      return { posts: await withMyReactions(page), nextCursor: more ? page[page.length - 1].created_at : null };
    },
    async getPost(id) {
      const row = check(await sb.from('post_feed').select('*').eq('id', id).maybeSingle()) as FeedRow | null;
      return row ? (await withMyReactions([row]))[0] : null;
    },
    async createPost({ content, files }) {
      const uid = await me();
      const imageUrls = await Promise.all(files.map((f) => api.uploadImage('post-images', f)));
      const row = check(
        await sb.from('posts').insert({ author_id: uid, content: content.trim(), image_urls: imageUrls }).select('id').single(),
      ) as { id: string };
      const post = await api.getPost(row.id);
      if (!post) throw new Error('The post was saved but could not be loaded.');
      return post;
    },
    async updatePost(id, content) {
      check(await sb.from('posts').update({ content: content.trim(), updated_at: new Date().toISOString() }).eq('id', id));
    },
    async deletePost(id) {
      check(await sb.from('posts').delete().eq('id', id));
    },
    async setReaction(postId, type) {
      const uid = await me();
      if (type) check(await sb.from('post_reactions').upsert({ post_id: postId, user_id: uid, type }));
      else check(await sb.from('post_reactions').delete().eq('post_id', postId).eq('user_id', uid));
    },
    async listComments(postId) {
      const rows = check(
        await sb.from('post_comments').select(`id, post_id, content, created_at, author:profiles(${MINI})`).eq('post_id', postId).order('created_at'),
      ) as unknown as { id: string; post_id: string; content: string; created_at: string; author: MiniProfile }[];
      return rows.map((r): Comment => ({ id: r.id, postId: r.post_id, content: r.content, createdAt: r.created_at, author: toSummary(r.author) }));
    },
    async addComment(postId, content) {
      const uid = await me();
      const r = check(
        await sb
          .from('post_comments')
          .insert({ post_id: postId, author_id: uid, content: content.trim() })
          .select(`id, post_id, content, created_at, author:profiles(${MINI})`)
          .single(),
      ) as unknown as { id: string; post_id: string; content: string; created_at: string; author: MiniProfile };
      return { id: r.id, postId: r.post_id, content: r.content, createdAt: r.created_at, author: toSummary(r.author) };
    },
    async deleteComment(id) {
      check(await sb.from('post_comments').delete().eq('id', id));
    },
    async sharePost(postId) {
      const uid = await me();
      check(await sb.from('post_shares').insert({ post_id: postId, user_id: uid }));
    },

    async listEvents() {
      const rows = check(
        await sb.from('events').select('*').gte('starts_at', new Date(Date.now() - 864e5 * 365).toISOString()).order('starts_at').limit(3),
      ) as { id: string; title: string; subtitle: string; starts_at: string; time_label: string; image_url: string }[];
      return rows.map((r) => ({ id: r.id, title: r.title, subtitle: r.subtitle, startsAt: r.starts_at, timeLabel: r.time_label, imageUrl: r.image_url }));
    },
    async listCommunities() {
      const rows = check(await sb.from('community_list').select('*').order('member_count', { ascending: false }).limit(4)) as {
        id: string;
        name: string;
        image_url: string;
        member_count: number;
        joined: boolean;
      }[];
      return rows.map((r) => ({ id: r.id, name: r.name, imageUrl: r.image_url, memberCount: Number(r.member_count), joined: r.joined }));
    },
    async setCommunityMembership(communityId, join) {
      const uid = await me();
      if (join) check(await sb.from('community_members').upsert({ community_id: communityId, user_id: uid }));
      else check(await sb.from('community_members').delete().eq('community_id', communityId).eq('user_id', uid));
    },
    async listMarketCategories() {
      const rows = check(await sb.from('market_categories').select('*').order('sort').limit(4)) as { id: string; name: string; image_url: string }[];
      return rows.map((r) => ({ id: r.id, name: r.name, imageUrl: r.image_url }));
    },
    async getAnnouncement() {
      const r = check(
        await sb.from('announcements').select('*').eq('active', true).order('created_at', { ascending: false }).limit(1).maybeSingle(),
      ) as { id: string; title: string; image_url: string; link_url: string } | null;
      return r ? { id: r.id, title: r.title, imageUrl: r.image_url, linkUrl: r.link_url } : null;
    },
    async getDailyActivity() {
      const uid = await me();
      const r = check(await sb.from('daily_activity').select('*').eq('user_id', uid).eq('day', today()).maybeSingle()) as {
        chant_rounds: number;
        read_chapters: number;
        seva_done: number;
      } | null;
      return { day: today(), chantRounds: r?.chant_rounds ?? 0, readChapters: r?.read_chapters ?? 0, sevaDone: r?.seva_done ?? 0 };
    },
    async updateDailyActivity(patch) {
      const uid = await me();
      const current = await api.getDailyActivity();
      const next = { ...current, ...patch };
      check(
        await sb.from('daily_activity').upsert({
          user_id: uid,
          day: next.day,
          chant_rounds: next.chantRounds,
          read_chapters: next.readChapters,
          seva_done: next.sevaDone,
        }),
      );
      return next;
    },

    async listSkills(userId) {
      const rows = check(await sb.from('skills').select('*').eq('user_id', userId).order('created_at')) as {
        id: string;
        user_id: string;
        name: string;
        level: Skill['level'];
        icon: Skill['icon'];
      }[];
      return rows.map((r) => ({ id: r.id, userId: r.user_id, name: r.name, level: r.level, icon: r.icon }));
    },
    async saveSkill(s) {
      const uid = await me();
      const row = { name: s.name, level: s.level, icon: s.icon, user_id: uid };
      const r = check(
        s.id
          ? await sb.from('skills').update(row).eq('id', s.id).select('*').single()
          : await sb.from('skills').insert(row).select('*').single(),
      ) as { id: string; user_id: string; name: string; level: Skill['level']; icon: Skill['icon'] };
      return { id: r.id, userId: r.user_id, name: r.name, level: r.level, icon: r.icon };
    },
    async deleteSkill(id) {
      check(await sb.from('skills').delete().eq('id', id));
    },
    async listCertificates(userId) {
      const rows = check(await sb.from('certificates').select('*').eq('user_id', userId).order('created_at')) as {
        id: string;
        user_id: string;
        title: string;
        issuer: string;
        level: Certificate['level'];
        status: Certificate['status'];
        image_url: string | null;
      }[];
      return rows.map((r) => ({ id: r.id, userId: r.user_id, title: r.title, issuer: r.issuer, level: r.level, status: r.status, imageUrl: r.image_url }));
    },
    async saveCertificate(c) {
      const uid = await me();
      const row = { title: c.title, issuer: c.issuer, level: c.level, status: c.status, image_url: c.imageUrl, user_id: uid };
      const r = check(
        c.id
          ? await sb.from('certificates').update(row).eq('id', c.id).select('*').single()
          : await sb.from('certificates').insert(row).select('*').single(),
      ) as { id: string; user_id: string; title: string; issuer: string; level: Certificate['level']; status: Certificate['status']; image_url: string | null };
      return { id: r.id, userId: r.user_id, title: r.title, issuer: r.issuer, level: r.level, status: r.status, imageUrl: r.image_url };
    },
    async deleteCertificate(id) {
      check(await sb.from('certificates').delete().eq('id', id));
    },
    async listFriends(userId) {
      const uid = await me();
      let q = sb
        .from('friendships')
        .select(`accepted, requester:profiles!friendships_requester_id_fkey(${MINI}), addressee:profiles!friendships_addressee_id_fkey(${MINI})`)
        .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`);
      if (userId !== uid) q = q.eq('accepted', true);
      const rows = check(await q) as unknown as { accepted: boolean; requester: MiniProfile; addressee: MiniProfile }[];
      return rows.map((r): Friend => {
        const outgoing = r.requester.id === userId;
        return {
          profile: toSummary(outgoing ? r.addressee : r.requester),
          status: r.accepted ? 'friends' : outgoing ? 'request_sent' : 'request_received',
        };
      });
    },
    async getFriendStatus(otherId): Promise<FriendStatus> {
      const uid = await me();
      if (uid === otherId) return 'self';
      const f = await friendship(uid, otherId);
      if (!f) return 'none';
      if (f.accepted) return 'friends';
      return f.requester_id === uid ? 'request_sent' : 'request_received';
    },
    async sendFriendRequest(otherId) {
      const uid = await me();
      check(await sb.from('friendships').insert({ requester_id: uid, addressee_id: otherId }));
    },
    async respondFriendRequest(otherId, accept) {
      const uid = await me();
      const q = sb.from('friendships');
      if (accept) check(await q.update({ accepted: true }).eq('requester_id', otherId).eq('addressee_id', uid));
      else check(await q.delete().eq('requester_id', otherId).eq('addressee_id', uid));
    },
    async removeFriend(otherId) {
      const uid = await me();
      check(
        await sb
          .from('friendships')
          .delete()
          .or(`and(requester_id.eq.${uid},addressee_id.eq.${otherId}),and(requester_id.eq.${otherId},addressee_id.eq.${uid})`),
      );
    },
    async listCourses(userId) {
      const rows = check(await sb.from('user_courses').select('*').eq('user_id', userId)) as { id: string; title: string; provider: string; progress: number }[];
      return rows.map((r) => ({ id: r.id, title: r.title, provider: r.provider, progress: r.progress }));
    },
    async listBadges(userId) {
      const rows = check(await sb.from('user_badges').select('*').eq('user_id', userId).order('earned_at', { ascending: false })) as {
        id: string;
        name: string;
        description: string;
        icon: string;
        earned_at: string;
      }[];
      return rows.map((r) => ({ id: r.id, name: r.name, description: r.description, icon: r.icon, earnedAt: r.earned_at }));
    },
    async listActivity(userId) {
      const [posts, comments, reactions] = await Promise.all([
        sb.from('posts').select('id, created_at').eq('author_id', userId).order('created_at', { ascending: false }).limit(15),
        sb.from('post_comments').select('id, post_id, created_at').eq('author_id', userId).order('created_at', { ascending: false }).limit(15),
        sb.from('post_reactions').select('post_id, created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(15),
      ]);
      const items: ActivityItem[] = [
        ...(check(posts) as { id: string; created_at: string }[]).map((p) => ({ id: `p${p.id}`, kind: 'post' as const, text: 'Shared a post', createdAt: p.created_at, postId: p.id })),
        ...(check(comments) as { id: string; post_id: string; created_at: string }[]).map((c) => ({ id: `c${c.id}`, kind: 'comment' as const, text: 'Commented on a post', createdAt: c.created_at, postId: c.post_id })),
        ...(check(reactions) as { post_id: string; created_at: string }[]).map((r) => ({ id: `r${r.post_id}`, kind: 'reaction' as const, text: 'Reacted to a post', createdAt: r.created_at, postId: r.post_id })),
      ];
      return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 30);
    },

    async listNotifications() {
      const uid = await me();
      const rows = check(
        await sb.from('notifications').select(`id, text, post_id, read, created_at, actor:profiles!notifications_actor_id_fkey(${MINI})`).eq('user_id', uid).order('created_at', { ascending: false }).limit(30),
      ) as unknown as { id: string; text: string; post_id: string | null; read: boolean; created_at: string; actor: MiniProfile | null }[];
      return rows.map((r) => ({ id: r.id, text: r.text, postId: r.post_id, read: r.read, createdAt: r.created_at, actor: r.actor ? toSummary(r.actor) : null }));
    },
    async markNotificationsRead() {
      const uid = await me();
      check(await sb.from('notifications').update({ read: true }).eq('user_id', uid).eq('read', false));
    },
    async getUnreadCounts() {
      const uid = await me();
      const { count } = await sb.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', uid).eq('read', false);
      return { notifications: count ?? 0, messages: 0 };
    },
    async search(query) {
      const s = query.trim().replace(/[%,()]/g, ' ');
      if (!s) return { people: [], posts: [] };
      const [people, posts] = await Promise.all([
        sb.from('profiles').select(MINI).or(`full_name.ilike.%${s}%,username.ilike.%${s}%`).limit(8),
        sb.from('post_feed').select('*').ilike('content', `%${s}%`).order('created_at', { ascending: false }).limit(10),
      ]);
      return {
        people: (check(people) as MiniProfile[]).map(toSummary),
        posts: await withMyReactions(check(posts) as FeedRow[]),
      };
    },
  };
  return api;
}
