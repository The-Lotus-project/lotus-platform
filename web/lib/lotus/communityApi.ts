'use client';

/**
 * Community feeds, private communities, Super Communities and community requests
 * (master spec stage 2, migration file 10, 20261211000000_communities.sql).
 *
 * Every rule is enforced by the database (row rules, guards and functions that
 * check the caller again); this module only shapes the data. Until file 10 is
 * applied, reads fall back to the first community version (text discussions),
 * so the live site keeps working before and after the SQL update.
 */
import { getSupabase } from '@/lib/supabase/client';
import { LotusError, toLotusError } from './errors';
import type { ProfileSummary } from './types';

type PgErr = { message: string; code?: string } | null;
type Res<T> = { data: T; error: PgErr };

const missing = (e: PgErr) =>
  !!e && (['PGRST202', 'PGRST204', 'PGRST205', '42P01', '42883', '42703'].includes(e.code ?? '') || /does not exist|schema cache/i.test(e.message));

function unwrap<T>(res: Res<T>, feature = 'Communities'): T {
  if (res.error) throw toLotusError(res.error, feature);
  return res.data;
}

/** Shown when a button needs database file 10 and it has not been applied yet. */
export const NEEDS_UPDATE = 'This needs the LOTUS database update for communities (file 10). Ask a LOTUS administrator.';
function needUpdate(e: PgErr): never {
  throw missing(e) ? new LotusError('not_configured', NEEDS_UPDATE) : toLotusError(e, 'Communities');
}

async function uid(): Promise<string> {
  const { data } = await getSupabase().auth.getUser();
  if (!data.user) throw new LotusError('unauthenticated', 'Please sign in again.');
  return data.user.id;
}

const summary = (r: { id: string; username?: string | null; full_name?: string | null; avatar_url?: string | null; is_verified?: boolean | null }): ProfileSummary => ({
  id: r.id,
  username: r.username ?? r.id,
  fullName: r.full_name || r.username || 'LOTUS member',
  avatarUrl: r.avatar_url ?? null,
  isVerified: Boolean(r.is_verified),
});

async function people(ids: string[]): Promise<Map<string, ProfileSummary>> {
  const unique = [...new Set(ids)].filter(Boolean);
  if (!unique.length) return new Map();
  const rows = unwrap(await getSupabase().from('profiles').select('id, username, full_name, avatar_url, is_verified').in('id', unique)) as Parameters<typeof summary>[0][];
  return new Map(rows.map((r) => [r.id, summary(r)]));
}

/* ------------------------------------------------------------------ */
/* Communities                                                         */
/* ------------------------------------------------------------------ */

export type CommunityRole = 'member' | 'moderator' | 'admin';
export type CommunityVisibility = 'public' | 'private';
export type CommunityPosting = 'members' | 'moderators';

export interface CommunityCard {
  id: string;
  name: string;
  imageUrl: string;
  memberCount: number;
  joined: boolean;
  isSuper: boolean;
  parentId: string | null;
  visibility: CommunityVisibility;
  category: string;
  description: string;
}

export interface CommunityInfo extends CommunityCard {
  coverUrl: string;
  rules: string;
  posting: CommunityPosting;
  createdAt: string | null;
  creator: ProfileSummary | null;
  myRole: CommunityRole | null;
  parent: { id: string; name: string; imageUrl: string } | null;
  children: CommunityCard[];
  myJoinRequest: { id: string; createdAt: string } | null;
  /** False until database file 10 is applied (no feeds with photos, rules or Super Communities yet). */
  upgraded: boolean;
}

type CommunityRowAny = Record<string, unknown> & { id: string | number; name: string };

function toCard(r: CommunityRowAny, list?: { member_count?: number; joined?: boolean }): CommunityCard {
  return {
    id: String(r.id),
    name: String(r.name),
    imageUrl: String(r.image_url ?? ''),
    memberCount: Number(list?.member_count ?? r.member_count ?? 0),
    joined: Boolean(list?.joined ?? r.joined),
    isSuper: Boolean(r.is_super),
    parentId: r.parent_id == null ? null : String(r.parent_id),
    visibility: r.visibility === 'private' ? 'private' : 'public',
    category: String(r.category ?? ''),
    description: String(r.description ?? ''),
  };
}

/** Every community (with member counts and whether you joined), for the Communities page. */
export async function listCommunityCards(search = ''): Promise<CommunityCard[]> {
  const sb = getSupabase();
  // select('*') reads whichever columns exist, before and after file 10.
  let q = sb.from('communities').select('*').order('name').limit(300);
  const s = search.replace(/[%_,()]/g, ' ').trim();
  if (s) q = q.ilike('name', `%${s}%`);
  const [rows, list] = await Promise.all([q, sb.from('community_list').select('id, member_count, joined').limit(1000)]);
  const counts = new Map(((unwrap(list) ?? []) as { id: string | number; member_count: number; joined: boolean }[]).map((r) => [String(r.id), r]));
  return ((unwrap(rows) ?? []) as CommunityRowAny[]).map((r) => toCard(r, counts.get(String(r.id))));
}

export async function getCommunityInfo(id: string): Promise<CommunityInfo | null> {
  const sb = getSupabase();
  const me = await uid();
  const [rowRes, listRes, roleRes, kidsRes] = await Promise.all([
    sb.from('communities').select('*').eq('id', id).maybeSingle(),
    sb.from('community_list').select('id, member_count, joined').eq('id', id).maybeSingle(),
    sb.from('community_members').select('role').eq('community_id', id).eq('user_id', me).maybeSingle(),
    sb.from('communities').select('*').eq('parent_id', id).order('name'),
  ]);
  const row = unwrap(rowRes) as CommunityRowAny | null;
  if (!row) return null;
  const list = unwrap(listRes) as { member_count: number; joined: boolean } | null;
  const role = roleRes.error ? null : ((roleRes.data as { role?: string } | null)?.role ?? (list?.joined ? 'member' : null));
  const upgraded = 'is_super' in row;
  const kids = kidsRes.error ? [] : ((kidsRes.data ?? []) as CommunityRowAny[]);
  let kidCounts = new Map<string, { member_count: number; joined: boolean }>();
  if (kids.length) {
    const kc = await sb.from('community_list').select('id, member_count, joined').in('id', kids.map((k) => k.id));
    kidCounts = new Map(((kc.data ?? []) as { id: string | number; member_count: number; joined: boolean }[]).map((r) => [String(r.id), r]));
  }
  const [parentRes, creatorMap, reqRes] = await Promise.all([
    row.parent_id != null ? sb.from('communities').select('id, name, image_url').eq('id', row.parent_id as string).maybeSingle() : Promise.resolve({ data: null, error: null }),
    row.created_by ? people([String(row.created_by)]) : Promise.resolve(new Map<string, ProfileSummary>()),
    upgraded && row.visibility === 'private' && !role
      ? sb.from('community_join_requests').select('id, created_at').eq('community_id', id).eq('user_id', me).eq('status', 'pending').maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  const parent = parentRes.data as { id: string | number; name: string; image_url: string } | null;
  const req = reqRes.data as { id: string; created_at: string } | null;
  return {
    ...toCard(row, list ?? undefined),
    coverUrl: String(row.cover_url ?? ''),
    rules: String(row.rules ?? ''),
    posting: row.posting === 'moderators' ? 'moderators' : 'members',
    createdAt: (row.created_at as string | null) ?? null,
    creator: row.created_by ? (creatorMap.get(String(row.created_by)) ?? null) : null,
    myRole: (role as CommunityRole | null) ?? null,
    parent: parent ? { id: String(parent.id), name: parent.name, imageUrl: parent.image_url ?? '' } : null,
    children: kids.map((k) => toCard(k, kidCounts.get(String(k.id)))),
    myJoinRequest: req ? { id: req.id, createdAt: req.created_at } : null,
    upgraded,
  };
}

export interface CommunitySettings {
  name: string;
  description: string;
  imageUrl: string;
  coverUrl: string;
  rules: string;
  category: string;
  visibility: CommunityVisibility;
  posting: CommunityPosting;
  /** The community's own admins and LOTUS admins (the database ignores it for anyone else). */
  isSuper?: boolean;
}

/** Create (members who completed the Content Creator form, and LOTUS admins) or edit (community admins and LOTUS admins) a community. */
export async function saveCommunitySettings(id: string | null, s: CommunitySettings, upgraded = true): Promise<string> {
  const sb = getSupabase();
  const row: Record<string, unknown> = { name: s.name.trim(), description: s.description.trim(), image_url: s.imageUrl };
  if (upgraded) {
    Object.assign(row, { cover_url: s.coverUrl, rules: s.rules.trim(), category: s.category.trim(), visibility: s.visibility, posting: s.posting });
    if (s.isSuper !== undefined) row.is_super = s.isSuper;
  }
  const res = id ? await sb.from('communities').update(row).eq('id', id).select('id') : await sb.from('communities').insert(row).select('id');
  const rows = unwrap(res as Res<{ id: string | number }[]>);
  if (!rows?.length) throw new LotusError('forbidden', 'Only this community’s admins can change its settings.');
  // A new community starts as a normal one; its creator (now its admin) then turns on Super Community.
  if (!id && upgraded && s.isSuper) unwrap(await sb.from('communities').update({ is_super: true }).eq('id', rows[0].id).select('id'));
  return String(rows[0].id);
}

/* ------------------------------------------------------------------ */
/* Members, roles and join requests                                    */
/* ------------------------------------------------------------------ */

export interface CommunityMember extends ProfileSummary {
  role: CommunityRole;
  joinedAt: string | null;
}

export async function listCommunityMembersWithRoles(id: string): Promise<CommunityMember[]> {
  const sb = getSupabase();
  let res = (await sb.from('community_members').select('user_id, role, joined_at').eq('community_id', id).limit(1000)) as Res<
    { user_id: string; role?: string; joined_at?: string }[]
  >;
  if (missing(res.error)) res = (await sb.from('community_members').select('user_id').eq('community_id', id).limit(1000)) as typeof res;
  const rows = unwrap(res) ?? [];
  const map = await people(rows.map((r) => r.user_id));
  const order = { admin: 0, moderator: 1, member: 2 } as const;
  return rows
    .map((r) => ({ ...(map.get(r.user_id) ?? summary({ id: r.user_id })), role: (r.role ?? 'member') as CommunityRole, joinedAt: r.joined_at ?? null }))
    .sort((a, b) => order[a.role] - order[b.role] || a.fullName.localeCompare(b.fullName));
}

export async function setMemberRole(communityId: string, userId: string, role: CommunityRole): Promise<void> {
  unwrap(await getSupabase().rpc('set_community_role', { p_community: communityId, p_user: userId, p_role: role }));
}

export async function removeMember(communityId: string, userId: string): Promise<void> {
  const rows = unwrap(await getSupabase().from('community_members').delete().eq('community_id', communityId).eq('user_id', userId).select('user_id'));
  if (!rows?.length) throw new LotusError('forbidden', 'Moderators can remove members, but not other moderators or admins.');
}

export async function joinCommunity(id: string, join: boolean): Promise<void> {
  const sb = getSupabase();
  const me = await uid();
  if (join) unwrap(await sb.from('community_members').insert({ community_id: id, user_id: me }));
  else unwrap(await sb.from('community_members').delete().eq('community_id', id).eq('user_id', me));
}

export async function requestToJoin(id: string, message: string): Promise<void> {
  const res = await getSupabase().from('community_join_requests').insert({ community_id: id, user_id: await uid(), message: message.trim() });
  if (res.error) needUpdate(res.error);
}

export async function cancelJoinRequest(requestId: string): Promise<void> {
  unwrap(await getSupabase().from('community_join_requests').delete().eq('id', requestId));
}

export interface JoinRequest {
  id: string;
  user: ProfileSummary;
  message: string;
  createdAt: string;
}

export async function listJoinRequests(id: string): Promise<JoinRequest[]> {
  const res = await getSupabase().from('community_join_requests').select('id, user_id, message, created_at').eq('community_id', id).eq('status', 'pending').order('created_at');
  if (missing(res.error)) return [];
  const rows = unwrap(res) as { id: string; user_id: string; message: string; created_at: string }[];
  const map = await people(rows.map((r) => r.user_id));
  return rows.map((r) => ({ id: r.id, user: map.get(r.user_id) ?? summary({ id: r.user_id }), message: r.message, createdAt: r.created_at }));
}

export async function decideJoinRequest(requestId: string, approve: boolean): Promise<void> {
  unwrap(await getSupabase().rpc('decide_join_request', { p_request: requestId, p_approve: approve }));
}

/* ------------------------------------------------------------------ */
/* Feeds                                                               */
/* ------------------------------------------------------------------ */

export interface FeedPost {
  id: string;
  communityId: string;
  communityName: string;
  author: ProfileSummary;
  content: string;
  imageUrls: string[];
  videoUrl: string;
  createdAt: string;
  editedAt: string | null;
  pinnedAt: string | null;
  isHidden: boolean;
  likeCount: number;
  commentCount: number;
  shareCount: number;
  likedByMe: boolean;
  viewerIsMember: boolean;
  viewerIsMod: boolean;
}

type FeedRow = {
  id: string;
  community_id: string;
  community_name: string;
  author_id: string;
  content: string;
  image_urls: string[] | null;
  video_url: string | null;
  created_at: string;
  edited_at: string | null;
  pinned_at: string | null;
  is_hidden: boolean;
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
  like_count: number;
  comment_count: number;
  share_count: number;
  liked_by_me: boolean;
  viewer_is_member: boolean;
  viewer_is_mod: boolean;
};

const toFeedPost = (r: FeedRow): FeedPost => ({
  id: r.id,
  communityId: String(r.community_id),
  communityName: r.community_name,
  author: summary({ id: r.author_id, username: r.username, full_name: r.full_name, avatar_url: r.avatar_url }),
  content: r.content ?? '',
  imageUrls: r.image_urls ?? [],
  videoUrl: r.video_url ?? '',
  createdAt: r.created_at,
  editedAt: r.edited_at,
  pinnedAt: r.pinned_at,
  isHidden: r.is_hidden,
  likeCount: r.like_count,
  commentCount: r.comment_count,
  shareCount: r.share_count,
  likedByMe: r.liked_by_me,
  viewerIsMember: r.viewer_is_member,
  viewerIsMod: r.viewer_is_mod,
});

export const FEED_PAGE = 20;

/** First version (before file 10): text discussions only. */
async function legacyFeed(id: string, communityName: string, joined: boolean, mod: boolean): Promise<FeedPost[]> {
  const rows = unwrap(
    await getSupabase().from('community_posts').select('id, community_id, author_id, content, created_at').eq('community_id', id).order('created_at', { ascending: false }).limit(100),
    'Community discussions',
  ) as { id: string; community_id: string; author_id: string; content: string; created_at: string }[];
  const map = await people(rows.map((r) => r.author_id));
  return rows.map((r) => ({
    id: r.id,
    communityId: String(r.community_id),
    communityName,
    author: map.get(r.author_id) ?? summary({ id: r.author_id }),
    content: r.content,
    imageUrls: [],
    videoUrl: '',
    createdAt: r.created_at,
    editedAt: null,
    pinnedAt: null,
    isHidden: false,
    likeCount: 0,
    commentCount: 0,
    shareCount: 0,
    likedByMe: false,
    viewerIsMember: joined,
    viewerIsMod: mod,
  }));
}

/** A community's own feed: pinned posts first (only on the first page), then newest first. */
export async function listCommunityFeed(c: Pick<CommunityInfo, 'id' | 'name' | 'joined' | 'myRole' | 'upgraded'>, before?: string): Promise<{ pinned: FeedPost[]; posts: FeedPost[] }> {
  if (!c.upgraded) return { pinned: [], posts: before ? [] : await legacyFeed(c.id, c.name, c.joined, c.myRole === 'admin' || c.myRole === 'moderator') };
  const sb = getSupabase();
  let q = sb.from('community_post_feed').select('*').eq('community_id', c.id).is('pinned_at', null).order('created_at', { ascending: false }).limit(FEED_PAGE);
  if (before) q = q.lt('created_at', before);
  const [pinned, posts] = await Promise.all([
    before ? Promise.resolve({ data: [], error: null }) : sb.from('community_post_feed').select('*').eq('community_id', c.id).not('pinned_at', 'is', null).order('pinned_at', { ascending: false }),
    q,
  ]);
  return { pinned: (unwrap(pinned as Res<FeedRow[]>) ?? []).map(toFeedPost), posts: (unwrap(posts as Res<FeedRow[]>) ?? []).map(toFeedPost) };
}

/** Central Super Community feed: its own posts and posts of its public sub-communities (rule in the database). */
export async function listSuperFeed(id: string, before?: string): Promise<FeedPost[]> {
  const res = await getSupabase().rpc('super_community_feed', { p_super: id, p_before: before ?? null, p_limit: FEED_PAGE });
  if (missing(res.error)) return [];
  return ((unwrap(res as Res<FeedRow[]>) ?? []) as FeedRow[]).map(toFeedPost);
}

export async function getFeedPost(id: string): Promise<FeedPost | null> {
  const res = await getSupabase().from('community_post_feed').select('*').eq('id', id).maybeSingle();
  if (missing(res.error)) return null;
  const row = unwrap(res as Res<FeedRow | null>);
  return row ? toFeedPost(row) : null;
}

export interface NewCommunityPost {
  content: string;
  imageUrls: string[];
  videoUrl: string;
}

export async function createCommunityPost(communityId: string, p: NewCommunityPost, upgraded = true): Promise<string> {
  const row: Record<string, unknown> = { community_id: communityId, author_id: await uid(), content: p.content.trim() };
  if (upgraded) Object.assign(row, { image_urls: p.imageUrls, video_url: p.videoUrl });
  else if (p.imageUrls.length || p.videoUrl) throw new LotusError('not_configured', NEEDS_UPDATE);
  const res = await getSupabase().from('community_posts').insert(row).select('id').single();
  if (res.error?.code === '42501' && /row-level security/i.test(res.error.message)) throw new LotusError('forbidden', 'Join this community to post.');
  return String((unwrap(res, 'Community posts') as { id: string }).id);
}

export async function editCommunityPost(id: string, content: string): Promise<void> {
  const rows = unwrap(await getSupabase().from('community_posts').update({ content: content.trim() }).eq('id', id).select('id'), 'Community posts');
  if (!rows?.length) throw new LotusError('forbidden', 'You can only edit your own posts.');
}

export async function deleteCommunityPost(id: string): Promise<void> {
  const rows = unwrap(await getSupabase().from('community_posts').delete().eq('id', id).select('id'), 'Community posts');
  if (!rows?.length) throw new LotusError('forbidden', 'You can only delete your own posts, or posts in a community you moderate.');
}

/** Moderators: pin (max 3 per community) or hide a post. */
export async function moderateCommunityPost(id: string, change: { pinned?: boolean; hidden?: boolean }): Promise<void> {
  const row: Record<string, unknown> = {};
  if (change.pinned !== undefined) row.pinned_at = change.pinned ? new Date().toISOString() : null;
  if (change.hidden !== undefined) row.hidden_at = change.hidden ? new Date().toISOString() : null;
  const res = await getSupabase().from('community_posts').update(row).eq('id', id).select('id');
  if (res.error) needUpdate(res.error);
  if (!res.data?.length) throw new LotusError('forbidden', 'Only this community’s moderators can do that.');
}

export async function setCommunityLike(postId: string, like: boolean): Promise<void> {
  const sb = getSupabase();
  const me = await uid();
  const res = like
    ? await sb.from('community_post_likes').insert({ post_id: postId, user_id: me })
    : await sb.from('community_post_likes').delete().eq('post_id', postId).eq('user_id', me);
  if (res.error && res.error.code !== '23505') needUpdate(res.error);
}

/** Records a share once per member and returns the post's share count. */
export async function shareCommunityPost(postId: string): Promise<number | null> {
  const sb = getSupabase();
  const res = await sb.from('community_post_shares').insert({ post_id: postId, user_id: await uid() });
  if (res.error && res.error.code !== '23505') return null;
  const n = await sb.from('community_post_shares').select('post_id', { count: 'exact', head: true }).eq('post_id', postId);
  return n.count ?? null;
}

export interface CommunityComment {
  id: string;
  postId: string;
  author: ProfileSummary;
  content: string;
  createdAt: string;
}

export async function listCommunityComments(postId: string): Promise<CommunityComment[]> {
  const res = await getSupabase().from('community_post_comments').select('id, post_id, author_id, content, created_at').eq('post_id', postId).order('created_at').limit(200);
  if (missing(res.error)) return [];
  const rows = unwrap(res) as { id: string; post_id: string; author_id: string; content: string; created_at: string }[];
  const map = await people(rows.map((r) => r.author_id));
  return rows.map((r) => ({ id: r.id, postId: r.post_id, author: map.get(r.author_id) ?? summary({ id: r.author_id }), content: r.content, createdAt: r.created_at }));
}

export async function addCommunityComment(postId: string, content: string): Promise<CommunityComment> {
  const me = await uid();
  const res = await getSupabase().from('community_post_comments').insert({ post_id: postId, author_id: me, content: content.trim() }).select('id, post_id, author_id, content, created_at').single();
  if (res.error?.code === '42501' && /row-level security/i.test(res.error.message)) throw new LotusError('forbidden', 'Join this community to comment.');
  if (res.error) needUpdate(res.error);
  const r = res.data as { id: string; post_id: string; author_id: string; content: string; created_at: string };
  const map = await people([me]);
  return { id: r.id, postId: r.post_id, author: map.get(me) ?? summary({ id: me }), content: r.content, createdAt: r.created_at };
}

export async function deleteCommunityComment(id: string): Promise<void> {
  const rows = unwrap(await getSupabase().from('community_post_comments').delete().eq('id', id).select('id'));
  if (!rows?.length) throw new LotusError('forbidden', 'You can only delete your own comments, or comments in a community you moderate.');
}

/* ------------------------------------------------------------------ */
/* Super Communities, creators, statistics                             */
/* ------------------------------------------------------------------ */

export async function setCommunityParent(childId: string, parentId: string | null): Promise<void> {
  const res = await getSupabase().rpc('set_community_parent', { p_child: childId, p_parent: parentId });
  if (res.error) needUpdate(res.error);
}

export async function setCommunityCreator(communityId: string, userId: string): Promise<void> {
  const res = await getSupabase().rpc('set_community_creator', { p_community: communityId, p_user: userId });
  if (res.error) needUpdate(res.error);
}

export interface CommunityStats {
  members: number;
  moderators: number;
  subCommunities: number;
  posts: number;
  postsLast7Days: number;
  comments: number;
  likes: number;
  pinned: number;
  networkMembers?: number;
  networkPosts?: number;
  pendingJoinRequests?: number;
  openReports?: number;
}

export async function getCommunityStats(id: string): Promise<CommunityStats | null> {
  const res = await getSupabase().rpc('community_stats', { p_community: id });
  if (missing(res.error)) return null;
  return unwrap(res) as CommunityStats;
}

/** A member's created communities and recent community posts (Community Creator profile). */
export async function getCreatorActivity(userId: string): Promise<{ created: CommunityCard[]; moderates: CommunityCard[]; recent: FeedPost[] }> {
  const sb = getSupabase();
  const [created, roles, recent] = await Promise.all([
    sb.from('communities').select('*').eq('created_by', userId).order('name').limit(50),
    sb.from('community_members').select('community_id, role').eq('user_id', userId).in('role', ['admin', 'moderator']).limit(100),
    sb.from('community_post_feed').select('*').eq('author_id', userId).eq('is_hidden', false).order('created_at', { ascending: false }).limit(5),
  ]);
  const createdRows = (created.error ? [] : (created.data ?? [])) as CommunityRowAny[];
  const createdIds = new Set(createdRows.map((r) => String(r.id)));
  const modIds = (roles.error ? [] : ((roles.data ?? []) as { community_id: string | number }[])).map((r) => String(r.community_id)).filter((id) => !createdIds.has(id));
  const modRows = modIds.length ? (((await sb.from('communities').select('*').in('id', modIds)).data ?? []) as CommunityRowAny[]) : [];
  const allIds = [...createdIds, ...modIds];
  const counts = allIds.length ? (((await sb.from('community_list').select('id, member_count, joined').in('id', allIds)).data ?? []) as { id: string | number; member_count: number; joined: boolean }[]) : [];
  const cm = new Map(counts.map((r) => [String(r.id), r]));
  return {
    created: createdRows.map((r) => toCard(r, cm.get(String(r.id)))),
    moderates: modRows.map((r) => toCard(r, cm.get(String(r.id)))),
    recent: recent.error ? [] : ((recent.data ?? []) as FeedRow[]).map(toFeedPost),
  };
}

/* ------------------------------------------------------------------ */
/* Community requests                                                  */
/* ------------------------------------------------------------------ */

export interface CommunityRequest {
  id: string;
  requester: ProfileSummary;
  name: string;
  description: string;
  category: string;
  visibility: CommunityVisibility;
  reason: string;
  status: 'pending' | 'approved' | 'declined';
  adminNote: string | null;
  communityId: string | null;
  createdAt: string;
  decidedAt: string | null;
}

type RequestRow = {
  id: string;
  requester_id: string;
  name: string;
  description: string;
  category: string;
  visibility: CommunityVisibility;
  reason: string;
  status: CommunityRequest['status'];
  admin_note: string | null;
  community_id: string | null;
  created_at: string;
  decided_at: string | null;
};

async function toRequests(rows: RequestRow[]): Promise<CommunityRequest[]> {
  const map = await people(rows.map((r) => r.requester_id));
  return rows.map((r) => ({
    id: r.id,
    requester: map.get(r.requester_id) ?? summary({ id: r.requester_id }),
    name: r.name,
    description: r.description,
    category: r.category,
    visibility: r.visibility,
    reason: r.reason,
    status: r.status,
    adminNote: r.admin_note,
    communityId: r.community_id,
    createdAt: r.created_at,
    decidedAt: r.decided_at,
  }));
}

/** Your own requests (members), or every request (LOTUS admins: the database decides). */
export async function listCommunityRequests(opts: { mine?: boolean; status?: CommunityRequest['status'] } = {}): Promise<CommunityRequest[] | null> {
  let q = getSupabase().from('community_requests').select('*').order('created_at', { ascending: false }).limit(200);
  if (opts.mine) q = q.eq('requester_id', await uid());
  if (opts.status) q = q.eq('status', opts.status);
  const res = await q;
  if (missing(res.error)) return null;
  return toRequests(unwrap(res) as RequestRow[]);
}

export async function submitCommunityRequest(r: { name: string; description: string; category: string; visibility: CommunityVisibility; reason: string }): Promise<void> {
  const res = await getSupabase().from('community_requests').insert({ requester_id: await uid(), ...r });
  if (res.error) needUpdate(res.error);
}

export async function withdrawCommunityRequest(id: string): Promise<void> {
  unwrap(await getSupabase().from('community_requests').delete().eq('id', id));
}

export async function decideCommunityRequest(id: string, approve: boolean, note: string): Promise<string | null> {
  return unwrap(await getSupabase().rpc('decide_community_request', { p_request: id, p_approve: approve, p_note: note || null })) as string | null;
}

/* ------------------------------------------------------------------ */
/* Reports (community moderators) and the Admin Panel overview         */
/* ------------------------------------------------------------------ */

export interface CommunityReport {
  id: string;
  postId: string;
  reason: string;
  details: string;
  status: string;
  snapshotText: string;
  createdAt: string;
}

export async function listCommunityReports(communityId: string): Promise<CommunityReport[]> {
  const sb = getSupabase();
  const posts = await sb.from('community_posts').select('id').eq('community_id', communityId).limit(1000);
  const ids = ((posts.data ?? []) as { id: string }[]).map((p) => p.id);
  if (!ids.length) return [];
  const res = await sb
    .from('content_reports')
    .select('id, target_id, reason, details, status, snapshot, created_at')
    .eq('target_type', 'community_post')
    .in('status', ['open', 'reviewing'])
    .in('target_id', ids)
    .order('created_at', { ascending: false });
  if (res.error) return [];
  return ((res.data ?? []) as { id: string; target_id: string; reason: string; details: string; status: string; snapshot: { text?: string }; created_at: string }[]).map((r) => ({
    id: r.id,
    postId: r.target_id,
    reason: r.reason,
    details: r.details,
    status: r.status,
    snapshotText: r.snapshot?.text ?? '',
    createdAt: r.created_at,
  }));
}

export async function resolveCommunityReport(id: string, status: 'actioned' | 'dismissed', action: 'none' | 'hide' | 'delete'): Promise<void> {
  const res = await getSupabase().rpc('resolve_community_report', { p_report: id, p_status: status, p_action: action });
  if (res.error) needUpdate(res.error);
}

export interface AdminCommunityRow {
  id: string;
  name: string;
  parentId: string | null;
  isSuper: boolean;
  visibility: CommunityVisibility;
  category: string;
  createdAt: string | null;
  creator: { id: string; username: string; fullName: string } | null;
  members: number;
  moderators: number;
  posts: number;
  postsLast7Days: number;
  hiddenPosts: number;
  openReports: number;
  pendingJoinRequests: number;
}

/** null until database file 10 is applied. */
export async function getAdminCommunityOverview(): Promise<{ pendingCommunityRequests: number; communities: AdminCommunityRow[] } | null> {
  const res = await getSupabase().rpc('admin_community_overview');
  if (missing(res.error)) return null;
  return unwrap(res) as { pendingCommunityRequests: number; communities: AdminCommunityRow[] };
}

/** Ids of the communities you are an admin of. */
export async function myAdminCommunityIds(): Promise<Set<string>> {
  const res = await getSupabase().from('community_members').select('community_id').eq('user_id', await uid()).eq('role', 'admin');
  return new Set(((res.data ?? []) as { community_id: string | number }[]).map((r) => String(r.community_id)));
}

/* ------------------------------------------------------------------ */
/* Super Community requests (file 13): adding someone else's community */
/* needs its admin's consent                                           */
/* ------------------------------------------------------------------ */

export interface SuperInvite {
  id: string;
  superId: string;
  superName: string;
  communityId: string;
  communityName: string;
  requestedBy: ProfileSummary;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
  /** True when you answer it (you are an admin of the invited community). */
  forMe: boolean;
}

export const NEEDS_FILE_13 = 'This needs the LOTUS database update of 13 December (file 13). Ask a LOTUS administrator.';

/** Adds a community to your Super Community: 'added' at once if you are an admin of both, otherwise 'requested'. */
export async function requestSuperLink(superId: string, communityId: string): Promise<'added' | 'requested'> {
  const res = await getSupabase().rpc('request_super_community_link', { p_super: superId, p_child: communityId });
  if (res.error) throw missing(res.error) ? new LotusError('not_configured', NEEDS_FILE_13) : toLotusError(res.error, 'Communities');
  return res.data as 'added' | 'requested';
}

export async function respondSuperInvite(inviteId: string, accept: boolean): Promise<void> {
  const res = await getSupabase().rpc('respond_super_community_invite', { p_invite: inviteId, p_accept: accept });
  if (res.error) throw toLotusError(res.error, 'Communities');
}

/** Requests about communities you are an admin of (sent or received). Empty before file 13. */
export async function listSuperInvites(): Promise<SuperInvite[]> {
  const sb = getSupabase();
  const res = await sb.from('super_community_invites').select('*').order('created_at', { ascending: false }).limit(100);
  if (res.error) {
    if (missing(res.error)) return [];
    throw toLotusError(res.error, 'Communities');
  }
  const rows = res.data as { id: string; super_id: string; community_id: string; requested_by: string; status: SuperInvite['status']; created_at: string }[];
  if (!rows.length) return [];
  const ids = [...new Set(rows.flatMap((r) => [r.super_id, r.community_id]))];
  const comms = unwrap(await sb.from('communities').select('id, name').in('id', ids)) as { id: string | number; name: string }[];
  const names = new Map(comms.map((c) => [String(c.id), c.name]));
  const me = await uid();
  const mine = unwrap(await sb.from('community_members').select('community_id').eq('user_id', me).eq('role', 'admin')) as { community_id: string | number }[];
  const adminOf = new Set(mine.map((m) => String(m.community_id)));
  const map = await people(rows.map((r) => r.requested_by));
  return rows.map((r) => ({
    id: r.id,
    superId: r.super_id,
    superName: names.get(r.super_id) ?? 'Super Community',
    communityId: r.community_id,
    communityName: names.get(r.community_id) ?? 'Community',
    requestedBy: map.get(r.requested_by) ?? summary({ id: r.requested_by }),
    status: r.status,
    createdAt: r.created_at,
    forMe: adminOf.has(r.community_id),
  }));
}

/** Communities where you are the admin (for Community settings). */
export async function listMyAdminCommunities(): Promise<{ id: string; name: string; isSuper: boolean; parentId: string | null }[]> {
  const sb = getSupabase();
  const me = await uid();
  const mine = unwrap(await sb.from('community_members').select('community_id').eq('user_id', me).eq('role', 'admin')) as { community_id: string | number }[];
  if (!mine.length) return [];
  const res = await sb.from('communities').select('id, name, is_super, parent_id').in('id', mine.map((m) => m.community_id)).order('name');
  const rows = (res.error && missing(res.error)
    ? unwrap(await sb.from('communities').select('id, name, parent_id').in('id', mine.map((m) => m.community_id)).order('name'))
    : unwrap(res)) as { id: string | number; name: string; is_super?: boolean; parent_id: string | number | null }[];
  return rows.map((r) => ({ id: String(r.id), name: r.name, isSuper: Boolean(r.is_super), parentId: r.parent_id == null ? null : String(r.parent_id) }));
}
