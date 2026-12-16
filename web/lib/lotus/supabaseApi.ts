'use client';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { LotusApi } from './api';
import { decodeCursor, olderThan, pageOf } from './cursor';
import { LotusError, toLotusError } from './errors';
import {
  checkUpload,
  isSafeLink,
  LIMITS,
  normalizeWebsite,
  oneOf,
  optionalText,
  POST_VISIBILITIES,
  REPORT_REASONS,
  REPORT_TARGETS,
  requireText,
  searchTerm,
  storagePath,
} from './validation';
import {
  MAX_ROLES,
  PROFILE_ROLES,
  DEFAULT_SETTINGS,
  type AnnouncementRecord,
  type FeaturedKind,
  type AuditEntry,
  type ContentReport,
  type EventRsvp,
  type FeedbackEntry,
  type NotificationItem,
  type PostVisibility,
  type UserSettings,
  type AdminMember,
  type AdminRole,
  type WebsiteStatus,
} from './types';
import type {
  ActivityItem,
  CalendarEvent,
  Community,
  CommunityPost,
  Conversation,
  Listing,
  Message,
  Certificate,
  Comment,
  CreatorApplication,
  CreatorApplicationStatus,
  Friend,
  FriendStatus,
  Post,
  Profile,
  ProfileSummary,
  ReactionType,
  Skill,
  StoryGroup,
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
  links?: string[] | null;
  marital_status?: string | null;
  is_verified: boolean;
  created_at: string;
};
type FeedRow = {
  id: string;
  author_id: string;
  content: string;
  image_urls: string[];
  created_at: string;
  visibility?: PostVisibility | null;
  edited_at?: string | null;
  is_hidden?: boolean | null;
  username: string | null;
  full_name: string;
  avatar_url: string | null;
  is_verified: boolean;
  reaction_counts: Partial<Record<ReactionType, number>>;
  comment_count: number;
  share_count: number;
  video_url?: string | null;
};
type CreatorApplicationRow = {
  id: string;
  user_id: string;
  full_name: string;
  username: string;
  email: string;
  country: string;
  state_city: string;
  spiritual_interests: string[];
  content_categories: string[];
  content_sources: string[];
  motivation: string;
  status: CreatorApplicationStatus;
  rejection_reason: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
  applicant?: MiniProfile | null;
};
type MiniProfile = Pick<ProfileRow, 'id' | 'username' | 'full_name' | 'avatar_url' | 'is_verified'>;

const MINI = 'id, username, full_name, avatar_url, is_verified';
/** Public profile columns only: never `*`, so private columns can never leak into the browser. */
const PROFILE_COLS_BASE = 'id, username, full_name, avatar_url, cover_url, bio, role, location, website, marital_status, is_verified, created_at';
const PROFILE_COLS = `${PROFILE_COLS_BASE}, links`;
const COMMENT_COLS = 'id, post_id, parent_id, content, created_at, updated_at, author_id';
const MESSAGE_PAGE = 40;
const SIGNED_URL_SECONDS = 60 * 60;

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
  // Older databases have no links column: the website then counts as the one link.
  links: (r.links ?? []).length ? (r.links ?? []).filter(isSafeLink) : r.website ? [r.website] : [],
  maritalStatus: (r.marital_status ?? '') as Profile['maritalStatus'],
  joinedAt: r.created_at,
});

const toApplication = (r: CreatorApplicationRow): CreatorApplication => ({
  id: r.id,
  userId: r.user_id,
  applicant: r.applicant ? toSummary(r.applicant) : null,
  fullName: r.full_name,
  username: r.username,
  email: r.email,
  country: r.country,
  stateCity: r.state_city,
  spiritualInterests: r.spiritual_interests ?? [],
  contentCategories: r.content_categories ?? [],
  contentSources: r.content_sources ?? [],
  motivation: r.motivation ?? '',
  status: r.status,
  rejectionReason: r.rejection_reason,
  reviewedAt: r.reviewed_at,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** Turns database errors from the creator workflow into messages a member can act on. */
function creatorError(e: { message: string; code?: string }): Error {
  if (e.code === '23505') return new Error('You already have an application in progress.');
  if (e.code === '42P01' || (/creator_applications|admin_users/.test(e.message) && /does not exist|schema cache/.test(e.message)))
    return new Error('Creator applications are not set up yet. Please run the creator_applications migration in Supabase.');
  if (e.code === '23514') return new Error('Some answers are missing or not allowed. Please check every section.');
  return new Error(e.message);
}

type CommunityRow = { id: string; name: string; image_url: string; member_count: number; joined: boolean };
type CommunityPostRow = { id: string; community_id: string; author_id: string; content: string; created_at: string };
type EventRow = {
  id: string;
  title: string;
  subtitle: string;
  starts_at: string;
  time_label: string;
  image_url: string;
  description?: string | null;
  location?: string | null;
  category?: string | null;
};
type ListingRow = {
  id: string;
  seller_id: string;
  category_id: string | null;
  title: string;
  description: string;
  price: number | string;
  currency: Listing['currency'];
  condition: Listing['condition'];
  location: string;
  image_urls: string[];
  status: Listing['status'];
  created_at: string;
};
type MessageRow = { id: string; conversation_id: string; sender_id: string; body: string; image_url: string | null; created_at: string };

const toCommunity = (r: CommunityRow): Community => ({
  id: String(r.id),
  name: r.name,
  imageUrl: r.image_url,
  memberCount: Number(r.member_count),
  joined: Boolean(r.joined),
});

const toEvent = (r: EventRow): CalendarEvent => ({
  id: String(r.id),
  title: r.title,
  subtitle: r.subtitle ?? '',
  startsAt: r.starts_at,
  timeLabel: r.time_label ?? '',
  imageUrl: r.image_url ?? '',
  description: r.description ?? '',
  location: r.location ?? '',
  category: r.category ?? 'Festival',
});

const toMessage = (r: MessageRow): Message => ({
  id: r.id,
  conversationId: r.conversation_id,
  senderId: r.sender_id,
  body: r.body,
  imageUrl: r.image_url,
  createdAt: r.created_at,
});

const unknownMember = (id: string): ProfileSummary => ({ id, username: id, fullName: 'LOTUS member', avatarUrl: null, isVerified: false });

/**
 * Like `check`, but turns "table does not exist" into a clear setup message,
 * so a missing migration never looks like an empty section.
 */
/** Rows per page in Admin > Members. */
export const MEMBERS_PAGE = 50;

function feature<T>(res: { data: T; error: { message: string; code?: string } | null }, name: string): T {
  if (res.error) throw toLotusError(res.error, name);
  return res.data;
}

function check<T>(res: { data: T; error: { message: string; code?: string } | null }): T {
  if (res.error) throw toLotusError(res.error);
  return res.data;
}

/** True when an RPC or column from the backend migration is missing (older database). */
const missing = (e: { code?: string; message: string } | null) =>
  !!e && (e.code === 'PGRST202' || e.code === '42883' || e.code === '42703' || e.code === 'PGRST204' || /does not exist|schema cache/i.test(e.message));

/** A table that does not exist yet (its migration has not been run). */
const tableMissing = (e: { code?: string; message: string } | null) =>
  !!e && (e.code === '42P01' || e.code === 'PGRST205' || missing(e));

/** Announcements whose dates make them live right now, in the given order. */
function liveFirst<T extends { starts_at?: string | null; ends_at?: string | null }>(rows: T[]): T[] {
  const now = Date.now();
  return rows.filter((r) => (!r.starts_at || new Date(r.starts_at).getTime() <= now) && (!r.ends_at || new Date(r.ends_at).getTime() > now));
}

type CommentRow = { id: string; post_id: string; parent_id?: string | null; content: string; created_at: string; updated_at?: string | null; author_id: string };
type NotificationRow = {
  id: string;
  text: string;
  post_id: string | null;
  read: boolean;
  created_at: string;
  type?: string | null;
  link?: string | null;
  actor: MiniProfile | null;
};

const toNotification = (r: NotificationRow): NotificationItem => ({
  id: r.id,
  // Soulmate requests: the database stores "friend request"; members see the Soulmate name.
  text: r.type === 'friend_request' || r.type === 'friend_accept' ? r.text.replace(/friend request/g, 'Soulmate request') : r.text,
  postId: r.post_id,
  read: r.read,
  createdAt: r.created_at,
  type: (r.type ?? 'system') as NotificationItem['type'],
  link: r.link && /^\/[^/\\]/.test(r.link) ? r.link : null,
  actor: r.actor ? toSummary(r.actor) : null,
  cursor: `${r.created_at}|${r.id}`,
});

export function createSupabaseApi(sb: SupabaseClient): LotusApi {
  async function me(): Promise<string> {
    const { data } = await sb.auth.getSession();
    const id = data.session?.user.id;
    if (!id) throw new Error('Please log in again.');
    return id;
  }

  /** Reads one profile row; falls back to the older columns before the links column exists. */
  async function profileRow(run: (cols: string) => PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>) {
    const res = await run(PROFILE_COLS);
    if (res.error && missing(res.error)) return check(await run(PROFILE_COLS_BASE));
    return check(res);
  }

  /**
   * Present Address, as the member chose to share it (Settings > Notifications & privacy).
   * The database decides (get_present_address); '' when it is hidden from the viewer.
   * Before the privacy SQL has run, the address still sits on the profiles row.
   */
  async function presentAddress(row: ProfileRow): Promise<string> {
    const res = await sb.rpc('get_present_address', { p_user: row.id });
    if (res.error && missing(res.error)) return row.location ?? '';
    return (check(res) as string | null) ?? '';
  }

  /**
   * The owner-only About fields and what the viewer may see (13 Dec update, file 13).
   * The database decides (get_profile_about). Before file 13 everything stays as it was.
   */
  async function withPrivateFields(row: ProfileRow, profile: Profile): Promise<Profile> {
    const [address, about] = await Promise.all([presentAddress(row), sb.rpc('get_profile_about', { p_user: row.id })]);
    profile.location = address;
    if (about.error && missing(about.error)) return profile;
    const a = check(about) as { about?: boolean; soulmates?: boolean; maritalStatus?: string | null } | null;
    profile.access = { about: Boolean(a?.about), soulmates: Boolean(a?.soulmates) };
    profile.maritalStatus = (a?.maritalStatus || row.marital_status || '') as Profile['maritalStatus'];
    return profile;
  }

  /** Ids an administrator pinned to the right sidebar ([] until the UI update SQL has been run). */
  async function featuredIds(kind: FeaturedKind): Promise<string[]> {
    const res = await sb.from('featured_items').select('item_id').eq('kind', kind).order('created_at', { ascending: false }).limit(20);
    if (tableMissing(res.error)) return [];
    return (check(res) as { item_id: string }[]).map((r) => r.item_id);
  }

  /** Turns stored attachment paths into short-lived signed URLs (private bucket). */
  async function signAttachments(rows: MessageRow[]): Promise<Message[]> {
    const paths = rows.map((r) => r.image_url).filter((u): u is string => !!u && u.startsWith('message-attachments/'));
    const signed = new Map<string, string>();
    if (paths.length) {
      const res = await sb.storage.from('message-attachments').createSignedUrls(
        paths.map((p) => p.slice('message-attachments/'.length)),
        SIGNED_URL_SECONDS,
      );
      for (const [i, item] of (res.data ?? []).entries()) if (item.signedUrl) signed.set(paths[i], item.signedUrl);
    }
    return rows.map((r) => ({ ...toMessage(r), imageUrl: r.image_url ? (r.image_url.startsWith('message-attachments/') ? signed.get(r.image_url) ?? null : r.image_url) : null }));
  }

  async function toComments(rows: CommentRow[]): Promise<Comment[]> {
    const people = await profileMap(rows.map((r) => r.author_id));
    return rows.map((r) => ({
      id: r.id,
      postId: r.post_id,
      parentId: r.parent_id ?? null,
      content: r.content,
      createdAt: r.created_at,
      editedAt: r.updated_at ?? null,
      author: people.get(r.author_id) ?? unknownMember(r.author_id),
    }));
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
      visibility: (r.visibility ?? 'public') as PostVisibility,
      editedAt: r.edited_at ?? null,
      isHidden: Boolean(r.is_hidden),
      videoUrl: isSafeLink(r.video_url ?? '') ? r.video_url ?? '' : '',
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

  /** Profiles for a set of member ids (no foreign-key join needed). */
  async function profileMap(ids: string[]): Promise<Map<string, ProfileSummary>> {
    const unique = [...new Set(ids)].filter(Boolean);
    if (!unique.length) return new Map();
    const rows = check(await sb.from('profiles').select(MINI).in('id', unique)) as MiniProfile[];
    return new Map(rows.map((r) => [r.id, toSummary(r)]));
  }
  async function profilesByIds(ids: string[]): Promise<ProfileSummary[]> {
    const map = await profileMap(ids);
    return ids.map((id) => map.get(id)).filter((p): p is ProfileSummary => Boolean(p));
  }
  const toCommunityPost = (r: CommunityPostRow, people: Map<string, ProfileSummary>): CommunityPost => ({
    id: r.id,
    communityId: String(r.community_id),
    author: people.get(r.author_id) ?? unknownMember(r.author_id),
    content: r.content,
    createdAt: r.created_at,
  });
  async function toListings(rows: ListingRow[], uid: string): Promise<Listing[]> {
    if (!rows.length) return [];
    const [people, saved] = await Promise.all([
      profileMap(rows.map((r) => r.seller_id)),
      sb.from('market_saved').select('listing_id').eq('user_id', uid).in('listing_id', rows.map((r) => r.id)),
    ]);
    const savedIds = new Set((feature(saved, 'Marketplace') as { listing_id: string }[]).map((s) => s.listing_id));
    return rows.map((r) => ({
      id: r.id,
      seller: people.get(r.seller_id) ?? unknownMember(r.seller_id),
      categoryId: r.category_id,
      title: r.title,
      description: r.description,
      price: Number(r.price),
      currency: r.currency,
      condition: r.condition,
      location: r.location,
      imageUrls: r.image_urls ?? [],
      status: r.status,
      saved: savedIds.has(r.id),
      createdAt: r.created_at,
    }));
  }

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
      const row = (await profileRow((cols) => sb.from('profiles').select(cols).eq('id', id).maybeSingle())) as ProfileRow | null;
      if (!row) return null;
      const profile = await withPrivateFields(row, toProfile(row));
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
      // ilike without wildcards = case-insensitive equality; escape _ and % so they match literally.
      const exact = username.trim().replace(/[\\%_]/g, (c) => `\\${c}`);
      const row = (await profileRow((cols) => sb.from('profiles').select(cols).ilike('username', exact).maybeSingle())) as ProfileRow | null;
      if (!row) return null;
      return withPrivateFields(row, toProfile(row));
    },
    async updateProfile(patch) {
      const uid = await me();
      const row: Partial<ProfileRow> = {};
      if (patch.fullName !== undefined) row.full_name = requireText(patch.fullName, 'Full name', LIMITS.fullName);
      if (patch.username !== undefined) {
        const u = patch.username.trim();
        if (!/^[A-Za-z0-9._]{3,30}$/.test(u)) throw new LotusError('validation', 'Usernames are 3 to 30 letters, numbers, dots or underscores.');
        row.username = u;
      }
      if (patch.avatarUrl !== undefined) row.avatar_url = patch.avatarUrl;
      if (patch.coverUrl !== undefined) row.cover_url = patch.coverUrl;
      if (patch.bio !== undefined) row.bio = optionalText(patch.bio, 'Bio', LIMITS.bio);
      if (patch.role !== undefined) row.role = optionalText(patch.role, 'Role', LIMITS.role);
      if (patch.location !== undefined) row.location = optionalText(patch.location, 'Present Address', LIMITS.presentAddress);
      if (patch.website !== undefined) row.website = normalizeWebsite(patch.website);
      if (patch.links !== undefined) {
        const links = patch.links.map((l) => normalizeWebsite(l)).filter(Boolean);
        if (links.length > 5) throw new LotusError('validation', 'You can add up to 5 links.');
        row.links = links;
        // The first link also fills the older "website" field, which other places still read.
        row.website = links[0] ?? '';
      }
      if (patch.roles !== undefined) {
        const bad = patch.roles.find((r) => !(PROFILE_ROLES as readonly string[]).includes(r));
        if (bad) throw new LotusError('validation', 'Please choose your role from the LOTUS list.');
        if (patch.roles.length > MAX_ROLES) throw new LotusError('validation', `Choose up to ${MAX_ROLES} roles.`);
        row.role = patch.roles.join(', ');
      }
      if (patch.maritalStatus !== undefined) row.marital_status = patch.maritalStatus;
      const res = await sb.from('profiles').update(row).eq('id', uid).select('id').single();
      if (res.error?.code === '23505') throw new LotusError('conflict', 'That username is already taken.');
      check(res);
      const updated = await api.getProfileById(uid);
      if (!updated) throw new Error('Your profile could not be loaded.');
      return updated;
    },
    async uploadImage(bucket, file) {
      const uid = await me();
      // Type and size are checked here for quick feedback, and again by the bucket
      // settings and storage policies; the extension comes from the content type.
      const { contentType, ext } = checkUpload(bucket, file);
      const path = storagePath(uid, ext);
      const { error } = await sb.storage.from(bucket).upload(path, file, { cacheControl: '3600', upsert: false, contentType });
      if (error) throw toLotusError(error, 'Uploads');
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
      const size = Math.min(Math.max(limit, 1), 50);
      let q = sb.from('post_feed').select('*').order('created_at', { ascending: false }).order('id', { ascending: false }).limit(size + 1);
      const c = decodeCursor(cursor);
      if (c) q = q.or(olderThan(c));
      if (authorId) q = q.eq('author_id', authorId);
      const { rows, next } = pageOf(check(await q) as FeedRow[], size);
      return { posts: await withMyReactions(rows), nextCursor: next };
    },
    async getPost(id) {
      const row = check(await sb.from('post_feed').select('*').eq('id', id).maybeSingle()) as FeedRow | null;
      return row ? (await withMyReactions([row]))[0] : null;
    },
    async createPost({ content, files, video = null, visibility = 'public' }) {
      const uid = await me();
      const text = optionalText(content, 'Your post', LIMITS.postText);
      if (!text && !files.length && !video) throw new LotusError('validation', 'Write something or add a photo or video.');
      if (video && files.length) throw new LotusError('validation', 'A post can have photos or one video, not both.');
      if (files.length > LIMITS.postImages) throw new LotusError('validation', `A post can have up to ${LIMITS.postImages} photos.`);
      oneOf(visibility, POST_VISIBILITIES, 'audience');
      files.forEach((f) => checkUpload('post-images', f));
      const imageUrls = await Promise.all(files.map((f) => api.uploadImage('post-images', f)));
      const insert: Record<string, unknown> = { author_id: uid, content: text, image_urls: imageUrls };
      // Post videos live in the existing video bucket ('reels'), in the author's own folder.
      if (video) insert.video_url = await api.uploadImage('reels', video);
      if (visibility !== 'public') insert.visibility = visibility;
      const res = await sb.from('posts').insert(insert).select('id').single();
      // The "only approved creators publish" policy rejects the insert until the application is approved.
      if (res.error?.code === '42501' && /row-level security/i.test(res.error.message))
        throw new LotusError('forbidden', 'Only approved LOTUS Content Creators can publish. Apply from the + button.');
      const saved = check(res) as { id: string };
      const post = await api.getPost(saved.id);
      if (!post) throw new Error('The post was saved but could not be loaded.');
      return post;
    },
    async updatePost(id, content) {
      const text = optionalText(content, 'Your post', LIMITS.postText);
      // RLS limits the update to your own post; `select` tells us whether a row changed.
      const rows = check(await sb.from('posts').update({ content: text }).eq('id', id).select('id')) as { id: string }[];
      if (!rows.length) throw new LotusError('forbidden', 'You can only edit your own posts.');
    },
    async deletePost(id) {
      const rows = check(await sb.from('posts').delete().eq('id', id).select('id')) as { id: string }[];
      if (!rows.length) throw new LotusError('forbidden', 'You can only delete your own posts.');
    },
    async setReaction(postId, type) {
      // One atomic database call: no duplicate reactions, counts stay consistent.
      const res = await sb.rpc('set_post_reaction', { p_post: postId, p_type: type });
      if (!missing(res.error)) return void check(res);
      const uid = await me();
      if (type) check(await sb.from('post_reactions').upsert({ post_id: postId, user_id: uid, type }));
      else check(await sb.from('post_reactions').delete().eq('post_id', postId).eq('user_id', uid));
    },
    async listComments(postId, opts) {
      const size = Math.min(Math.max(opts?.limit ?? 20, 1), 100);
      let q = sb.from('post_comments').select(COMMENT_COLS).eq('post_id', postId).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(size + 1);
      const c = decodeCursor(opts?.before);
      if (c) q = q.or(olderThan(c));
      let res = await q;
      if (missing(res.error)) {
        // Before the backend migration: no parent_id / updated_at columns.
        res = await sb.from('post_comments').select('id, post_id, content, created_at, author_id').eq('post_id', postId).order('created_at', { ascending: false }).limit(size + 1) as typeof res;
      }
      const { rows, next } = pageOf(check(res) as unknown as CommentRow[], size);
      return { comments: (await toComments(rows)).reverse(), olderCursor: next };
    },
    async addComment(postId, content, parentId) {
      const uid = await me();
      const text = requireText(content, 'Your comment', LIMITS.comment);
      const row: Record<string, unknown> = { post_id: postId, author_id: uid, content: text };
      if (parentId) row.parent_id = parentId;
      const res = await sb.from('post_comments').insert(row).select(parentId ? COMMENT_COLS : 'id, post_id, content, created_at, author_id').single();
      if (res.error?.code === '42501') throw new LotusError('forbidden', 'This post is not available for comments.');
      return (await toComments([check(res) as unknown as CommentRow]))[0];
    },
    async updateComment(id, content) {
      const text = requireText(content, 'Your comment', LIMITS.comment);
      const rows = check(await sb.from('post_comments').update({ content: text }).eq('id', id).select(COMMENT_COLS)) as unknown as CommentRow[];
      if (!rows.length) throw new LotusError('forbidden', 'You can only edit your own comments.');
      return (await toComments(rows))[0];
    },
    async deleteComment(id) {
      const rows = check(await sb.from('post_comments').delete().eq('id', id).select('id')) as { id: string }[];
      if (!rows.length) throw new LotusError('forbidden', 'You can delete your own comments, or comments on your posts.');
    },
    async sharePost(postId) {
      const res = await sb.rpc('record_post_share', { p_post: postId });
      if (!missing(res.error)) return Number(check(res));
      const uid = await me();
      const ins = await sb.from('post_shares').insert({ post_id: postId, user_id: uid });
      if (ins.error && ins.error.code !== '23505') check(ins);
      const n = await sb.from('post_shares').select('post_id', { count: 'exact', head: true }).eq('post_id', postId);
      return n.count ?? 0;
    },

    async listEvents() {
      // Right sidebar: only events an administrator pinned, upcoming ones only (from the start of today).
      const ids = await featuredIds('event');
      if (!ids.length) return [];
      const rows = check(
        await sb.from('events').select('*').in('id', ids).gte('starts_at', new Date(new Date().setHours(0, 0, 0, 0)).toISOString()).order('starts_at').limit(3),
      ) as { id: string; title: string; subtitle: string; starts_at: string; time_label: string; image_url: string }[];
      return rows.map((r) => ({ id: r.id, title: r.title, subtitle: r.subtitle, startsAt: r.starts_at, timeLabel: r.time_label, imageUrl: r.image_url }));
    },
    async listCommunities() {
      // Right sidebar: only communities an administrator pinned.
      const ids = await featuredIds('community');
      if (!ids.length) return [];
      const rows = check(await sb.from('community_list').select('*').in('id', ids).order('member_count', { ascending: false }).limit(4)) as {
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
      // The live announcement (pinned first, then newest); advertisements have their own section.
      const r = liveFirst(
        check(
          await sb.from('announcements').select('*').eq('kind', 'announcement').eq('active', true).order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(20),
        ) as AnnouncementRow[],
      )[0];
      if (!r) return null;
      return {
        id: r.id,
        title: r.title,
        imageUrl: isSafeLink(r.image_url) ? r.image_url : '',
        linkUrl: isSafeLink(r.link_url) ? r.link_url : '',
        body: r.body ?? '',
        kind: r.kind ?? 'announcement',
      };
    },
    async listAds() {
      // Live advertisements only (published, inside their dates), at most three.
      const rows = liveFirst(
        check(
          await sb
            .from('announcements')
            .select('*')
            .eq('kind', 'advertisement')
            .eq('placement', 'right_rail')
            .eq('active', true)
            .order('pinned', { ascending: false })
            .order('created_at', { ascending: false })
            .limit(10),
        ) as AnnouncementRow[],
      ).slice(0, 3);
      return rows.map((r) => ({
        id: r.id,
        title: r.title,
        imageUrl: isSafeLink(r.image_url) ? r.image_url : '',
        linkUrl: isSafeLink(r.link_url) ? r.link_url : '',
        body: r.body ?? '',
        kind: 'advertisement' as const,
      }));
    },
    async listFeaturedListings() {
      // Right sidebar: only active listings an administrator pinned.
      const ids = await featuredIds('listing');
      if (!ids.length) return [];
      const uid = await me();
      const rows = feature(await sb.from('market_listings').select('*').in('id', ids).eq('status', 'active').order('created_at', { ascending: false }).limit(4), 'Marketplace') as ListingRow[];
      return toListings(rows, uid);
    },
    async listFeatured() {
      const res = await sb.from('featured_items').select('kind, item_id');
      if (tableMissing(res.error)) return [];
      return (feature(res, 'Featured items') as { kind: FeaturedKind; item_id: string }[]).map((r) => ({ kind: r.kind, itemId: r.item_id }));
    },
    async setFeatured(kind, itemId, featured) {
      const res = await sb.rpc('set_featured', { p_kind: kind, p_item: itemId, p_featured: featured });
      if (missing(res.error)) throw new LotusError('not_configured', 'Run the LOTUS UI update SQL (file 8) in Supabase first.');
      feature(res, 'Featured items');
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
      const bad = (n: number, max: number) => !Number.isInteger(n) || n < 0 || n > max;
      if (bad(next.chantRounds, 192) || bad(next.readChapters, 100) || bad(next.sevaDone, 50))
        throw new LotusError('validation', 'Those numbers are outside the allowed range.');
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
      if (otherId === uid) throw new LotusError('validation', 'You cannot send a request to yourself.');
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
      const [posts, comments, reactions, hidden] = await Promise.all([
        sb.from('posts').select('id, created_at').eq('author_id', userId).order('created_at', { ascending: false }).limit(15),
        sb.from('post_comments').select('id, post_id, created_at').eq('author_id', userId).order('created_at', { ascending: false }).limit(15),
        sb.from('post_reactions').select('post_id, created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(15),
        sb.from('activity_hidden').select('item_key').eq('user_id', userId).limit(1000),
      ]);
      // Items the member removed from their Activity (none before the UI update SQL has been run).
      const removed = new Set(tableMissing(hidden.error) ? [] : (check(hidden) as { item_key: string }[]).map((h) => h.item_key));
      const items: ActivityItem[] = [
        ...(check(posts) as { id: string; created_at: string }[]).map((p) => ({ id: `p${p.id}`, kind: 'post' as const, text: 'Shared a post', createdAt: p.created_at, postId: p.id })),
        ...(check(comments) as { id: string; post_id: string; created_at: string }[]).map((c) => ({ id: `c${c.id}`, kind: 'comment' as const, text: 'Commented on a post', createdAt: c.created_at, postId: c.post_id })),
        ...(check(reactions) as { post_id: string; created_at: string }[]).map((r) => ({ id: `r${r.post_id}`, kind: 'reaction' as const, text: 'Reacted to a post', createdAt: r.created_at, postId: r.post_id })),
      ];
      return items
        .filter((i) => !removed.has(i.id))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 30);
    },
    async removeActivity(itemKey) {
      const uid = await me();
      const res = await sb.from('activity_hidden').upsert({ user_id: uid, item_key: itemKey }, { onConflict: 'user_id,item_key', ignoreDuplicates: true });
      if (tableMissing(res.error)) throw new LotusError('not_configured', 'Run the LOTUS UI update SQL (file 8) in Supabase first.');
      feature(res, 'Activity');
    },
    async listMemberCommunities(userId) {
      const rows = feature(await sb.from('community_members').select('community_id').eq('user_id', userId).limit(200), 'Communities') as { community_id: string }[];
      if (!rows.length) return [];
      const list = feature(await sb.from('community_list').select('*').in('id', rows.map((r) => r.community_id)).order('name'), 'Communities') as CommunityRow[];
      return list.map(toCommunity);
    },

    async listStories() {
      const uid = await me();
      const read = (cols: string) =>
        sb
          .from('stories')
          .select(`${cols}, author:profiles!stories_user_id_fkey(${MINI})`)
          .gt('expires_at', new Date().toISOString())
          .order('created_at', { ascending: true })
          .limit(300);
      let res = await read('id, image_url, caption, created_at, audio_url');
      // Before database file 13 stories have no audio column.
      if (res.error && missing(res.error)) res = await read('id, image_url, caption, created_at');
      const rows = check(res) as unknown as { id: string; image_url: string; caption: string; created_at: string; audio_url?: string; author: MiniProfile }[];
      // View counts for your own stories (the policy only lets the owner read them).
      const own = rows.filter((r) => r.author.id === uid).map((r) => r.id);
      const views = new Map<string, number>();
      if (own.length) {
        const v = await sb.from('story_views').select('story_id').in('story_id', own);
        if (!v.error) for (const row of v.data as { story_id: string }[]) views.set(row.story_id, (views.get(row.story_id) ?? 0) + 1);
      }
      const groups = new Map<string, StoryGroup>();
      for (const r of rows) {
        const g = groups.get(r.author.id) ?? { author: toSummary(r.author), stories: [] };
        g.stories.push({
          id: r.id,
          imageUrl: r.image_url,
          caption: r.caption,
          createdAt: r.created_at,
          audioUrl: isSafeLink(r.audio_url ?? '') ? (r.audio_url ?? '') : '',
          ...(r.author.id === uid ? { viewCount: views.get(r.id) ?? 0 } : {}),
        });
        groups.set(r.author.id, g);
      }
      // Your own stories first, then whoever posted most recently.
      const last = (g: StoryGroup) => g.stories[g.stories.length - 1].createdAt;
      return [...groups.values()].sort((a, b) => (a.author.id === uid ? -1 : b.author.id === uid ? 1 : last(b).localeCompare(last(a))));
    },
    async addStory(file, caption = '', audioUrl = '') {
      const uid = await me();
      const text = optionalText(caption, 'Caption', LIMITS.storyCaption);
      checkUpload('stories', file);
      const url = await api.uploadImage('stories', file);
      // The database sets the 24-hour expiry itself, and checks the audio is the member's own or from the LOTUS library.
      check(await sb.from('stories').insert({ user_id: uid, image_url: url, caption: text, ...(audioUrl ? { audio_url: audioUrl } : {}) }));
    },
    async deleteStory(id) {
      const uid = await me();
      check(await sb.from('stories').delete().eq('id', id).eq('user_id', uid));
    },
    async markStoryViewed(id) {
      const uid = await me();
      const res = await sb.from('story_views').upsert({ story_id: id, viewer_id: uid }, { onConflict: 'story_id,viewer_id', ignoreDuplicates: true });
      // Your own story, or a database without story views: nothing to record.
      if (res.error && !missing(res.error) && res.error.code !== '42501') check(res);
    },
    async listStoryViewers(id) {
      const rows = feature(
        await sb.from('story_views').select('viewer_id, viewed_at').eq('story_id', id).order('viewed_at', { ascending: false }).limit(500),
        'Story views',
      ) as { viewer_id: string; viewed_at: string }[];
      const people = await profileMap(rows.map((r) => r.viewer_id));
      return rows.map((r) => ({ viewer: people.get(r.viewer_id) ?? unknownMember(r.viewer_id), viewedAt: r.viewed_at }));
    },
    async sendFeedback(input) {
      const uid = await me();
      const message = requireText(input.message, 'Your message', 2000);
      oneOf(input.category, ['idea', 'problem', 'praise', 'other'] as const, 'category');
      if (input.rating !== null && (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5))
        throw new LotusError('validation', 'Ratings are 1 to 5 stars.');
      check(
        await sb.from('feedback').insert({
          user_id: uid,
          category: input.category,
          rating: input.rating,
          message,
          page: input.page.slice(0, 200),
        }),
      );
    },

    async listNotifications(opts) {
      const uid = await me();
      const size = Math.min(Math.max(opts?.limit ?? 30, 1), 100);
      const build = (cols: string) => {
        let q = sb.from('notifications').select(cols).eq('user_id', uid).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(size);
        const c = decodeCursor(opts?.before);
        if (c) q = q.or(olderThan(c));
        return q;
      };
      const actor = `actor:profiles!notifications_actor_id_fkey(${MINI})`;
      let res = await build(`id, text, post_id, read, created_at, type, link, ${actor}`);
      if (missing(res.error)) res = await build(`id, text, post_id, read, created_at, ${actor}`);
      return (check(res) as unknown as NotificationRow[]).map(toNotification);
    },
    async deleteNotification(id) {
      const uid = await me();
      check(await sb.from('notifications').delete().eq('id', id).eq('user_id', uid));
    },
    subscribeToNotifications(onChange) {
      let channel: ReturnType<typeof sb.channel> | null = null;
      let closed = false;
      // Realtime only delivers rows the member may read (RLS), and the filter keeps it to their own.
      me()
        .then((uid) => {
          if (closed) return;
          channel = sb
            .channel(`notifications:${uid}`)
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${uid}` }, () => onChange())
            .subscribe();
        })
        .catch(() => undefined);
      return () => {
        closed = true;
        if (channel) sb.removeChannel(channel);
      };
    },
    async markNotificationsRead() {
      const uid = await me();
      check(await sb.from('notifications').update({ read: true }).eq('user_id', uid).eq('read', false));
    },
    async getUnreadCounts() {
      const uid = await me();
      const [notes, msgs] = await Promise.all([
        sb.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', uid).eq('read', false),
        sb.rpc('messenger_unread_count'),
      ]);
      // Before the Messenger migration runs the function is missing; show no badge rather than an error.
      return { notifications: notes.count ?? 0, messages: msgs.error ? 0 : Number(msgs.data ?? 0) };
    },
    async search(query) {
      const s = searchTerm(query);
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

    async getCreatorAccess() {
      const uid = await me();
      const [roleRow, latest] = await Promise.all([
        sb.from('admin_users').select('user_id, role').eq('user_id', uid).maybeSingle(),
        sb.from('creator_applications').select('*').eq('user_id', uid).order('created_at', { ascending: false }).limit(1).maybeSingle(),
      ]);
      // Before the Admin Panel migration admin_users has no role column: every admin is a plain Admin.
      const admin = roleRow.error && missing(roleRow.error) ? await sb.from('admin_users').select('user_id').eq('user_id', uid).maybeSingle() : roleRow;
      if (admin.error) throw creatorError(admin.error);
      if (latest.error) throw creatorError(latest.error);
      const application = latest.data ? toApplication(latest.data as CreatorApplicationRow) : null;
      const isAdmin = !!admin.data;
      const role = (admin.data as { role?: string } | null)?.role;
      const adminRole: AdminRole | null = !isAdmin ? null : role === 'super_admin' ? 'super_admin' : 'admin';
      return { isAdmin, adminRole, canPublish: isAdmin || application?.status === 'approved', application };
    },
    async submitCreatorApplication(input) {
      const uid = await me();
      // Name, username and email are filled in from the account by the database trigger.
      const res = await sb
        .from('creator_applications')
        .insert({
          user_id: uid,
          country: input.country.trim(),
          state_city: input.stateCity.trim(),
          spiritual_interests: input.spiritualInterests,
          content_categories: input.contentCategories,
          content_sources: input.contentSources,
          motivation: input.motivation.trim().slice(0, 500),
          declarations_accepted: input.declarationsAccepted,
          accuracy_confirmed: input.accuracyConfirmed,
        })
        .select('*')
        .single();
      if (res.error) throw creatorError(res.error);
      return toApplication(res.data as CreatorApplicationRow);
    },
    async listCreatorApplications(status) {
      let q = sb
        .from('creator_applications')
        .select(`*, applicant:profiles!creator_applications_user_id_fkey(${MINI})`)
        .order('created_at', { ascending: false })
        .limit(500);
      if (status) q = q.eq('status', status);
      const res = await q;
      if (res.error) throw creatorError(res.error);
      return (res.data as unknown as CreatorApplicationRow[]).map(toApplication);
    },
    async reviewCreatorApplication(id, status, reason) {
      const res = await sb.rpc('review_creator_application', { p_application_id: id, p_status: status, p_reason: reason?.trim() || null });
      if (res.error) throw creatorError(res.error);
    },

    /* ---------------- notifications page ---------------- */

    async markNotificationRead(id) {
      const uid = await me();
      check(await sb.from('notifications').update({ read: true }).eq('id', id).eq('user_id', uid));
    },

    /* ---------------- communities ---------------- */

    async listAllCommunities(search) {
      let q = sb.from('community_list').select('*').order('member_count', { ascending: false }).limit(200);
      const s = searchTerm(search);
      if (s) q = q.ilike('name', `%${s}%`);
      const rows = feature(await q, 'Communities') as CommunityRow[];
      return rows.map(toCommunity);
    },
    async getCommunity(id) {
      const [listRes, detailRes] = await Promise.all([
        sb.from('community_list').select('*').eq('id', id).maybeSingle(),
        sb.from('communities').select('id, description, created_at').eq('id', id).maybeSingle(),
      ]);
      const row = feature(listRes, 'Communities') as CommunityRow | null;
      if (!row) return null;
      const extra = feature(detailRes, 'Communities') as { description: string; created_at: string | null } | null;
      return { ...toCommunity(row), description: extra?.description ?? '', createdAt: extra?.created_at ?? null };
    },
    async saveCommunity({ id, name, description, imageUrl }) {
      const uid = await me();
      const row = { name: name.trim(), description: description.trim(), image_url: imageUrl };
      const res = id
        ? await sb.from('communities').update(row).eq('id', id).select('id').single()
        : await sb.from('communities').insert({ ...row, created_by: uid }).select('id').single();
      const saved = feature(res, 'Communities') as { id: string };
      const detail = await api.getCommunity(saved.id);
      if (!detail) throw new Error('The community was saved but could not be loaded.');
      return detail;
    },
    async deleteCommunity(id) {
      feature(await sb.from('communities').delete().eq('id', id), 'Communities');
    },
    async listCommunityMembers(id) {
      const rows = feature(await sb.from('community_members').select('user_id').eq('community_id', id).limit(500), 'Communities') as {
        user_id: string;
      }[];
      return profilesByIds(rows.map((r) => r.user_id));
    },
    async listCommunityPosts(id) {
      const rows = feature(
        await sb.from('community_posts').select('*').eq('community_id', id).order('created_at', { ascending: false }).limit(100),
        'Community discussions',
      ) as CommunityPostRow[];
      const people = await profileMap(rows.map((r) => r.author_id));
      return rows.map((r) => toCommunityPost(r, people));
    },
    async addCommunityPost(id, content) {
      const uid = await me();
      const res = await sb.from('community_posts').insert({ community_id: id, author_id: uid, content: content.trim() }).select('*').single();
      if (res.error && /row-level security/i.test(res.error.message)) throw new Error('Join this community to start a discussion.');
      const row = feature(res, 'Community discussions') as CommunityPostRow;
      return toCommunityPost(row, await profileMap([uid]));
    },
    async deleteCommunityPost(postId) {
      feature(await sb.from('community_posts').delete().eq('id', postId), 'Community discussions');
    },

    /* ---------------- Vedic calendar ---------------- */

    async listEventsBetween(fromIso, toIso) {
      const rows = feature(
        await sb.from('events').select('*').gte('starts_at', fromIso).lt('starts_at', toIso).order('starts_at').limit(300),
        'Calendar',
      ) as EventRow[];
      return rows.map(toEvent);
    },
    async getEvent(id) {
      const row = feature(await sb.from('events').select('*').eq('id', id).maybeSingle(), 'Calendar') as EventRow | null;
      return row ? toEvent(row) : null;
    },
    async saveEvent({ id, ...e }) {
      const row = {
        title: e.title.trim(),
        subtitle: e.subtitle.trim(),
        description: e.description.trim(),
        location: e.location.trim(),
        category: e.category,
        starts_at: e.startsAt,
        time_label: e.timeLabel.trim(),
        image_url: e.imageUrl,
      };
      const res = id ? await sb.from('events').update(row).eq('id', id).select('*').single() : await sb.from('events').insert(row).select('*').single();
      return toEvent(feature(res, 'Calendar') as EventRow);
    },
    async deleteEvent(id) {
      feature(await sb.from('events').delete().eq('id', id), 'Calendar');
    },

    /* ---------------- marketplace ---------------- */

    async listAllMarketCategories() {
      const rows = check(await sb.from('market_categories').select('*').order('sort')) as { id: string; name: string; image_url: string; created_by?: string | null }[];
      return rows.map((r) => ({ id: String(r.id), name: r.name, imageUrl: r.image_url, createdBy: r.created_by ?? null }));
    },
    async addMarketCategory(name, imageUrl) {
      const label = requireText(name, 'Category name', 40);
      if (label.length < 2) throw new LotusError('validation', 'Category names are 2 to 40 characters.');
      if (imageUrl && !isSafeLink(imageUrl)) throw new LotusError('validation', 'The image must be uploaded through LOTUS.');
      const existing = check(await sb.from('market_categories').select('id, name, sort')) as { id: string; name: string; sort: number }[];
      if (existing.some((c) => c.name.trim().toLowerCase() === label.toLowerCase())) throw new LotusError('validation', 'That category already exists.');
      const base = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'category';
      let id = base;
      for (let n = 2; existing.some((c) => c.id === id); n++) id = `${base}-${n}`;
      const sort = existing.reduce((m, c) => Math.max(m, c.sort ?? 0), 0) + 1;
      const res = await sb.from('market_categories').insert({ id, name: label, image_url: imageUrl.trim(), sort }).select('id, name, image_url').single();
      if (res.error && /row-level security|permission/i.test(res.error.message))
        throw new LotusError('forbidden', 'Only approved shop owners and LOTUS administrators can add marketplace categories.');
      const r = check(res) as { id: string; name: string; image_url: string };
      return { id: String(r.id), name: r.name, imageUrl: r.image_url, createdBy: await me() };
    },
    async listListings({ categoryId, search, sort = 'newest', sellerId, savedOnly }) {
      const uid = await me();
      let ids: string[] | null = null;
      if (savedOnly) {
        const saved = feature(await sb.from('market_saved').select('listing_id').eq('user_id', uid), 'Marketplace') as { listing_id: string }[];
        ids = saved.map((s) => s.listing_id);
        if (!ids.length) return [];
      }
      let q = sb.from('market_listings').select('*').limit(120);
      if (ids) q = q.in('id', ids);
      if (sellerId) q = q.eq('seller_id', sellerId);
      else if (!savedOnly) q = q.eq('status', 'active');
      if (categoryId) q = q.eq('category_id', categoryId);
      const s = searchTerm(search);
      if (s) q = q.or(`title.ilike.%${s}%,description.ilike.%${s}%`);
      q =
        sort === 'price_asc'
          ? q.order('price', { ascending: true })
          : sort === 'price_desc'
            ? q.order('price', { ascending: false })
            : q.order('created_at', { ascending: false });
      return toListings(feature(await q, 'Marketplace') as ListingRow[], uid);
    },
    async getListing(id) {
      const uid = await me();
      const row = feature(await sb.from('market_listings').select('*').eq('id', id).maybeSingle(), 'Marketplace') as ListingRow | null;
      return row ? (await toListings([row], uid))[0] : null;
    },
    async saveListing({ id, ...l }) {
      const uid = await me();
      const row = {
        category_id: l.categoryId,
        title: l.title.trim(),
        description: l.description.trim(),
        price: l.price,
        currency: l.currency,
        condition: l.condition,
        location: l.location.trim(),
        image_urls: l.imageUrls,
        status: l.status,
        updated_at: new Date().toISOString(),
      };
      const res = id
        ? await sb.from('market_listings').update(row).eq('id', id).select('*').single()
        : await sb.from('market_listings').insert({ ...row, seller_id: uid }).select('*').single();
      return (await toListings([feature(res, 'Marketplace') as ListingRow], uid))[0];
    },
    async deleteListing(id) {
      feature(await sb.from('market_listings').delete().eq('id', id), 'Marketplace');
    },
    async setListingSaved(id, saved) {
      const uid = await me();
      if (saved) feature(await sb.from('market_saved').upsert({ user_id: uid, listing_id: id }), 'Marketplace');
      else feature(await sb.from('market_saved').delete().eq('user_id', uid).eq('listing_id', id), 'Marketplace');
    },

    /* ---------------- reels ---------------- */

    async listReels(opts) {
      const uid = await me();
      type ReelRow = { id: string; author_id: string; video_url: string; caption: string; created_at: string; audio_url?: string; audio_mixed?: boolean };
      let rows: ReelRow[];
      if (opts?.savedOnly) {
        // Saved reels (file 14): most recently saved first. Before file 14 there are none.
        const saves = await sb.from('reel_saves').select('reel_id').eq('user_id', uid).order('created_at', { ascending: false }).limit(100);
        if (tableMissing(saves.error)) return [];
        const ids = (feature(saves, 'Saved reels') as { reel_id: string }[]).map((r) => r.reel_id);
        if (!ids.length) return [];
        const found = feature(await sb.from('reels').select('*').in('id', ids), 'Reels') as ReelRow[];
        rows = ids.map((id) => found.find((r) => r.id === id)).filter((r): r is ReelRow => !!r);
      } else {
        let q = sb.from('reels').select('*').order('created_at', { ascending: false }).limit(50);
        if (opts?.authorId) q = q.eq('author_id', opts.authorId);
        rows = feature(await q, 'Reels') as ReelRow[];
      }
      if (!rows.length) return [];
      const ids = rows.map((r) => r.id);
      // Reactions (file 14 adds the type; before that every like is "like").
      let likes = await sb.from('reel_likes').select('reel_id, user_id, type').in('reel_id', ids);
      if (missing(likes.error)) likes = (await sb.from('reel_likes').select('reel_id, user_id').in('reel_id', ids)) as typeof likes;
      const [people, comments, saves] = await Promise.all([
        profileMap(rows.map((r) => r.author_id)),
        sb.from('reel_comments').select('reel_id').in('reel_id', ids),
        sb.from('reel_saves').select('reel_id').eq('user_id', uid).in('reel_id', ids),
      ]);
      const likeRows = feature(likes, 'Reels') as { reel_id: string; user_id: string; type?: ReactionType }[];
      const commentRows = tableMissing(comments.error) ? [] : (feature(comments, 'Reel comments') as { reel_id: string }[]);
      const saved = new Set(tableMissing(saves.error) ? [] : (feature(saves, 'Saved reels') as { reel_id: string }[]).map((r) => r.reel_id));
      return rows.map((r) => {
        const mine = likeRows.filter((l) => l.reel_id === r.id);
        const counts: Partial<Record<ReactionType, number>> = {};
        for (const l of mine) counts[l.type ?? 'like'] = (counts[l.type ?? 'like'] ?? 0) + 1;
        const my = mine.find((l) => l.user_id === uid);
        return {
          id: r.id,
          author: people.get(r.author_id) ?? unknownMember(r.author_id),
          videoUrl: r.video_url,
          caption: r.caption,
          createdAt: r.created_at,
          audioUrl: isSafeLink(r.audio_url ?? '') ? (r.audio_url ?? '') : '',
          audioMixed: Boolean(r.audio_mixed),
          reactionCounts: counts,
          reactionTotal: mine.length,
          myReaction: my ? (my.type ?? 'like') : null,
          commentCount: commentRows.filter((c) => c.reel_id === r.id).length,
          saved: saved.has(r.id),
        };
      });
    },
    async createReel(file, caption, audioUrl = '', audioMixed = false) {
      const uid = await me();
      const url = await api.uploadImage('reels', file);
      const base: Record<string, unknown> = { author_id: uid, video_url: url, caption: caption.trim().slice(0, 300) };
      const row: Record<string, unknown> = { ...base, ...(audioUrl ? { audio_url: audioUrl } : {}), ...(audioMixed ? { audio_mixed: true } : {}) };
      let res = await sb.from('reels').insert(row);
      // Before file 14 there is no audio_mixed column: save the mixed file alone, so the audio is not played twice.
      if (audioMixed && missing(res.error)) res = await sb.from('reels').insert(base);
      if (res.error && /row-level security/i.test(res.error.message))
        throw new Error('Only approved Content Creators can publish reels. Apply from the + button.');
      feature(res, 'Reels');
    },
    async deleteReel(id) {
      feature(await sb.from('reels').delete().eq('id', id), 'Reels');
    },
    async updateReelCaption(id, caption) {
      const rows = feature(await sb.from('reels').update({ caption: caption.trim().slice(0, 300) }).eq('id', id).select('id'), 'Reels') as { id: string }[];
      if (!rows.length) throw new Error('Only the person who posted this reel can edit it.');
    },
    async setReelReaction(id, type) {
      const uid = await me();
      if (!type) return void feature(await sb.from('reel_likes').delete().eq('reel_id', id).eq('user_id', uid), 'Reels');
      const res = await sb.from('reel_likes').upsert({ reel_id: id, user_id: uid, type }, { onConflict: 'reel_id,user_id' });
      // Before file 14 a reel has only "like".
      if (missing(res.error)) return void feature(await sb.from('reel_likes').upsert({ reel_id: id, user_id: uid }), 'Reels');
      feature(res, 'Reels');
    },
    async setReelSaved(id, saved) {
      const uid = await me();
      if (saved) feature(await sb.from('reel_saves').upsert({ reel_id: id, user_id: uid }), 'Saved reels');
      else feature(await sb.from('reel_saves').delete().eq('reel_id', id).eq('user_id', uid), 'Saved reels');
    },
    async listReelComments(reelId) {
      const rows = feature(
        await sb.from('reel_comments').select('id, reel_id, author_id, body, created_at').eq('reel_id', reelId).order('created_at', { ascending: true }).limit(200),
        'Reel comments',
      ) as { id: string; reel_id: string; author_id: string; body: string; created_at: string }[];
      const people = await profileMap(rows.map((r) => r.author_id));
      return rows.map((r) => ({ id: r.id, reelId: r.reel_id, author: people.get(r.author_id) ?? unknownMember(r.author_id), body: r.body, createdAt: r.created_at }));
    },
    async addReelComment(reelId, body) {
      const uid = await me();
      const r = feature(
        await sb.from('reel_comments').insert({ reel_id: reelId, author_id: uid, body: body.trim().slice(0, 1000) }).select('id, reel_id, author_id, body, created_at').single(),
        'Reel comments',
      ) as { id: string; reel_id: string; author_id: string; body: string; created_at: string };
      const people = await profileMap([uid]);
      return { id: r.id, reelId: r.reel_id, author: people.get(uid) ?? unknownMember(uid), body: r.body, createdAt: r.created_at };
    },
    async deleteReelComment(id) {
      feature(await sb.from('reel_comments').delete().eq('id', id), 'Reel comments');
    },

    /* ---------------- messenger ---------------- */

    async listConversations() {
      const uid = await me();
      const mine = feature(await sb.from('conversation_members').select('conversation_id, last_read_at').eq('user_id', uid), 'Messenger') as {
        conversation_id: string;
        last_read_at: string;
      }[];
      if (!mine.length) return [];
      const ids = mine.map((m) => m.conversation_id);
      const [members, convs] = await Promise.all([
        sb.from('conversation_members').select('conversation_id, user_id').in('conversation_id', ids).neq('user_id', uid),
        sb.from('conversations').select('id, updated_at').in('id', ids).order('updated_at', { ascending: false }),
      ]);
      const memberRows = feature(members, 'Messenger') as { conversation_id: string; user_id: string }[];
      const convRows = feature(convs, 'Messenger') as { id: string; updated_at: string }[];
      const people = await profileMap(memberRows.map((m) => m.user_id));
      const out: Conversation[] = [];
      await Promise.all(
        convRows.map(async (c) => {
          const otherId = memberRows.find((m) => m.conversation_id === c.id)?.user_id;
          if (!otherId) return;
          const lastRead = mine.find((m) => m.conversation_id === c.id)?.last_read_at ?? c.updated_at;
          const [last, unread] = await Promise.all([
            sb.from('messages').select('body, image_url, sender_id, created_at').eq('conversation_id', c.id).order('created_at', { ascending: false }).limit(1).maybeSingle(),
            sb.from('messages').select('id', { count: 'exact', head: true }).eq('conversation_id', c.id).neq('sender_id', uid).gt('created_at', lastRead),
          ]);
          const l = check(last) as { body: string; image_url: string | null; sender_id: string; created_at: string } | null;
          out.push({
            id: c.id,
            other: people.get(otherId) ?? unknownMember(otherId),
            lastMessage: l ? `${l.sender_id === uid ? 'You: ' : ''}${l.body || (l.image_url ? '📷 Photo' : '')}` : 'No messages yet',
            lastAt: l?.created_at ?? c.updated_at,
            unread: unread.count ?? 0,
          });
        }),
      );
      return out.sort((a, b) => b.lastAt.localeCompare(a.lastAt));
    },
    async startConversation(otherUserId) {
      const res = await sb.rpc('start_direct_conversation', { other: otherUserId });
      return feature(res, 'Messenger') as string;
    },
    async getConversation(id) {
      const list = await api.listConversations();
      return list.find((c) => c.id === id) ?? null;
    },
    async listMessages(conversationId, opts) {
      const size = Math.min(Math.max(opts?.limit ?? MESSAGE_PAGE, 1), 200);
      let q = sb.from('messages').select('*').eq('conversation_id', conversationId).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(size + 1);
      const c = decodeCursor(opts?.before);
      if (c) q = q.or(olderThan(c));
      const { rows, next } = pageOf(feature(await q, 'Messenger') as MessageRow[], size);
      return { messages: (await signAttachments(rows)).reverse(), olderCursor: next };
    },
    subscribeToMessages(conversationId, onMessage) {
      // Postgres changes are filtered by conversation and still checked against RLS,
      // so a member only ever receives messages of conversations they belong to.
      const channel = sb
        .channel(`messages:${conversationId}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` }, (payload) => {
          signAttachments([payload.new as MessageRow]).then(([m]) => onMessage(m)).catch(() => undefined);
        })
        .subscribe();
      return () => {
        sb.removeChannel(channel);
      };
    },
    async sendMessage(conversationId, body, image) {
      const uid = await me();
      const text = optionalText(body, 'Your message', LIMITS.message);
      if (!text && !image) throw new LotusError('validation', 'Write a message or attach a photo.');
      let imagePath: string | null = null;
      if (image) {
        // Private bucket: <conversation>/<sender>/<file>; shown through short-lived signed URLs.
        const { contentType, ext } = checkUpload('message-attachments', image);
        const name = `${conversationId}/${storagePath(uid, ext)}`;
        const up = await sb.storage.from('message-attachments').upload(name, image, { upsert: false, contentType });
        if (up.error) throw toLotusError(up.error, 'Message attachments');
        imagePath = `message-attachments/${name}`;
      }
      const res = await sb.from('messages').insert({ conversation_id: conversationId, sender_id: uid, body: text, image_url: imagePath }).select('*').single();
      return (await signAttachments([feature(res, 'Messenger') as MessageRow]))[0];
    },
    async markConversationRead(conversationId) {
      feature(await sb.rpc('mark_conversation_read', { conv: conversationId }), 'Messenger');
    },

    /* ---------------- daily activity ---------------- */

    async getDailyHistory(days) {
      const uid = await me();
      const from = new Date(Date.now() - 864e5 * Math.max(days, 366)).toISOString().slice(0, 10);
      const rows = check(
        await sb.from('daily_activity').select('day, chant_rounds, read_chapters, seva_done').eq('user_id', uid).gte('day', from).order('day', { ascending: false }),
      ) as { day: string; chant_rounds: number; read_chapters: number; seva_done: number }[];
      const all = rows.map((r) => ({ day: r.day, chantRounds: r.chant_rounds, readChapters: r.read_chapters, sevaDone: r.seva_done }));
      let streak = 0;
      const cursor = new Date();
      // Today still counts as "in progress": the streak runs up to yesterday if today has no rounds yet.
      if (!all.find((d) => d.day === today() && d.chantRounds > 0)) cursor.setDate(cursor.getDate() - 1);
      for (;;) {
        const key = cursor.toISOString().slice(0, 10);
        if (!all.find((d) => d.day === key && d.chantRounds > 0)) break;
        streak++;
        cursor.setDate(cursor.getDate() - 1);
      }
      const cutoff = new Date(Date.now() - 864e5 * (days - 1)).toISOString().slice(0, 10);
      return { days: all.filter((d) => d.day >= cutoff), chantStreak: streak };
    },

    /* ---------------- settings ---------------- */

    async changePassword(newPassword) {
      const { error } = await sb.auth.updateUser({ password: newPassword });
      if (error) throw new Error(error.message);
    },
    async changeEmail(newEmail) {
      const { error } = await sb.auth.updateUser({ email: newEmail.trim() });
      if (error) throw new Error(error.message);
    },
    async signOutEverywhere() {
      const { error } = await sb.auth.signOut({ scope: 'global' });
      if (error) throw new Error(error.message);
    },
    async getSettings() {
      const uid = await me();
      const row = feature(await sb.from('user_settings').select('*').eq('user_id', uid).maybeSingle(), 'Settings') as SettingsRow | null;
      return row ? toSettings(row) : { ...DEFAULT_SETTINGS };
    },
    async saveSettings(patch) {
      const uid = await me();
      const next = { ...(await api.getSettings()), ...patch };
      oneOf(next.allowMessagesFrom, ['everyone', 'friends'] as const, 'messaging option');
      oneOf(next.presentAddressVisibility, ['everyone', 'friends', 'only_me'] as const, 'Present Address option');
      oneOf(next.aboutVisibility, ['everyone', 'friends', 'only_me'] as const, 'About option');
      oneOf(next.soulmatesVisibility, ['everyone', 'friends', 'only_me'] as const, 'Soulmate option');
      const base = {
        user_id: uid,
        notify_comments: next.notifyComments,
        notify_reactions: next.notifyReactions,
        notify_shares: next.notifyShares,
        notify_friend_requests: next.notifyFriendRequests,
        allow_messages_from: next.allowMessagesFrom,
        updated_at: new Date().toISOString(),
      };
      let res = await sb
        .from('user_settings')
        .upsert({
          ...base,
          present_address_visibility: next.presentAddressVisibility,
          about_visibility: next.aboutVisibility,
          soulmates_visibility: next.soulmatesVisibility,
        })
        .select('*')
        .single();
      // Before the 13 Dec update there are no About / Soulmate columns: save the rest.
      if (res.error && missing(res.error) && patch.aboutVisibility === undefined && patch.soulmatesVisibility === undefined)
        res = await sb.from('user_settings').upsert({ ...base, present_address_visibility: next.presentAddressVisibility }).select('*').single();
      // Before the privacy SQL has run there is no Present Address column: save the rest.
      if (res.error && missing(res.error) && patch.presentAddressVisibility === undefined)
        res = await sb.from('user_settings').upsert(base).select('*').single();
      return toSettings(feature(res, 'Settings') as SettingsRow);
    },
    async deleteAccount(confirmation) {
      if (confirmation.trim() !== 'DELETE') throw new LotusError('validation', 'Type DELETE to confirm.');
      await me();
      let res: Response;
      try {
        // The server identifies the member from their session cookie, never from the body.
        res = await fetch('/api/account/delete', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ confirm: 'DELETE' }),
        });
      } catch (e) {
        throw toLotusError(e);
      }
      const body = (await res.json().catch(() => ({}))) as { error?: { kind?: string; message?: string } };
      if (!res.ok) {
        const kind = (body.error?.kind ?? (res.status === 501 ? 'not_configured' : 'server')) as LotusError['kind'];
        throw new LotusError(kind, body.error?.message ?? 'Your account could not be deleted. Please try again.');
      }
      await sb.auth.signOut().catch(() => undefined);
    },

    /* ---------------- events: RSVP ---------------- */

    async getEventRsvp(eventId) {
      return toRsvp(feature(await sb.rpc('get_event_rsvp', { p_event: eventId }), 'Event RSVPs'));
    },
    async setEventRsvp(eventId, status) {
      if (status !== null) oneOf(status, ['going', 'interested'] as const, 'RSVP');
      return toRsvp(feature(await sb.rpc('set_event_rsvp', { p_event: eventId, p_status: status }), 'Event RSVPs'));
    },

    /* ---------------- safety ---------------- */

    async reportContent(input) {
      const uid = await me();
      oneOf(input.targetType, REPORT_TARGETS, 'item');
      oneOf(input.reason, REPORT_REASONS, 'reason');
      const details = optionalText(input.details, 'Details', LIMITS.reportDetails);
      const res = await sb.from('content_reports').insert({
        reporter_id: uid,
        target_type: input.targetType,
        target_id: String(input.targetId),
        reason: input.reason,
        details,
      });
      if (res.error?.code === '23505') throw new LotusError('conflict', 'You already reported this. Our moderators will review it.');
      feature(res, 'Reporting');
    },
    async blockMember(memberId) {
      const uid = await me();
      if (memberId === uid) throw new LotusError('validation', 'You cannot block yourself.');
      const res = await sb.from('user_blocks').upsert({ blocker_id: uid, blocked_id: memberId }, { onConflict: 'blocker_id,blocked_id', ignoreDuplicates: true });
      feature(res, 'Blocking');
    },
    async unblockMember(memberId) {
      const uid = await me();
      feature(await sb.from('user_blocks').delete().eq('blocker_id', uid).eq('blocked_id', memberId), 'Blocking');
    },
    async isBlocked(memberId) {
      const uid = await me();
      const res = await sb.from('user_blocks').select('blocked_id').eq('blocker_id', uid).eq('blocked_id', memberId).maybeSingle();
      if (missing(res.error)) return false;
      return !!check(res);
    },
    async listBlocked() {
      const uid = await me();
      const rows = feature(await sb.from('user_blocks').select('blocked_id, created_at').eq('blocker_id', uid).order('created_at', { ascending: false }), 'Blocking') as {
        blocked_id: string;
      }[];
      return profilesByIds(rows.map((r) => r.blocked_id));
    },

    /* ---------------- admin ---------------- */

    async listReports(status) {
      let q = sb.from('content_reports').select('*').order('created_at', { ascending: false }).limit(200);
      if (status) q = q.eq('status', status);
      const rows = feature(await q, 'Reports') as ReportRow[];
      const people = await profileMap(rows.map((r) => r.reporter_id));
      return rows.map(
        (r): ContentReport => ({
          id: r.id,
          reporter: people.get(r.reporter_id) ?? null,
          targetType: r.target_type,
          targetId: r.target_id,
          reason: r.reason,
          details: r.details,
          snapshot: {
            authorId: r.snapshot?.author_id,
            text: r.snapshot?.text,
            media: r.snapshot?.media,
            username: r.snapshot?.username,
          },
          status: r.status,
          resolution: r.resolution,
          reviewedAt: r.reviewed_at,
          createdAt: r.created_at,
        }),
      );
    },
    async resolveReport(id, status, action = 'none', note) {
      feature(await sb.rpc('resolve_report', { p_report: id, p_status: status, p_action: action, p_note: note?.trim() || null }), 'Reports');
    },
    async moderateContent(type, id, action, note) {
      feature(await sb.rpc('moderate_content', { p_type: type, p_id: String(id), p_action: action, p_note: note?.trim() || null }), 'Moderation');
    },
    async listAuditLog(before) {
      const size = 50;
      let q = sb.from('admin_audit_log').select('*').order('created_at', { ascending: false }).order('id', { ascending: false }).limit(size + 1);
      const c = decodeCursor(before);
      if (c) q = q.or(olderThan(c));
      const { rows, next } = pageOf(feature(await q, 'Audit log') as AuditRow[], size);
      const people = await profileMap(rows.map((r) => r.actor_id ?? '').filter(Boolean));
      return {
        olderCursor: next,
        entries: rows.map(
          (r): AuditEntry => ({
            id: String(r.id),
            actor: r.actor_id ? people.get(r.actor_id) ?? unknownMember(r.actor_id) : null,
            action: r.action,
            targetType: r.target_type,
            targetId: r.target_id,
            details: r.details ?? {},
            createdAt: r.created_at,
          }),
        ),
      };
    },
    async listAnnouncements() {
      const rows = feature(await sb.from('announcements').select('*').order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(200), 'Announcements') as AnnouncementRow[];
      return rows.map(toAnnouncement);
    },
    async saveAnnouncement({ id, ...a }) {
      const title = requireText(a.title, 'Title', LIMITS.announcementTitle);
      const body = optionalText(a.body, 'Text', LIMITS.announcementBody);
      if (!isSafeLink(a.linkUrl) || !isSafeLink(a.imageUrl)) throw new LotusError('validation', 'Links must start with https:// or /.');
      if (a.startsAt && a.endsAt && new Date(a.endsAt) <= new Date(a.startsAt)) throw new LotusError('validation', 'The end must be after the start.');
      const row = {
        title,
        body,
        image_url: a.imageUrl.trim(),
        link_url: a.linkUrl.trim(),
        kind: oneOf(a.kind, ['announcement', 'advertisement'] as const, 'type'),
        active: a.active,
        pinned: a.pinned,
        starts_at: a.startsAt || null,
        ends_at: a.endsAt || null,
        placement: a.kind === 'advertisement' && a.placement === 'feed' ? 'feed' : 'right_rail',
        // Only sent when set, so the form also works before database file 11 adds the column.
        ...(a.campaignId !== undefined ? { campaign_id: a.campaignId || null } : {}),
      };
      const res = id
        ? await sb.from('announcements').update(row).eq('id', id).select('*').single()
        : await sb.from('announcements').insert(row).select('*').single();
      return toAnnouncement(feature(res, 'Announcements') as AnnouncementRow);
    },
    async deleteAnnouncement(id) {
      const rows = feature(await sb.from('announcements').delete().eq('id', id).select('id'), 'Announcements') as { id: string }[];
      if (!rows.length) throw new LotusError('forbidden', 'Only LOTUS administrators can delete announcements.');
    },
    async listFeedback() {
      const rows = feature(await sb.from('feedback').select('*').order('created_at', { ascending: false }).limit(200), 'Feedback') as {
        id: string;
        user_id: string | null;
        category: FeedbackEntry['category'];
        rating: number | null;
        message: string;
        page: string | null;
        created_at: string;
      }[];
      const people = await profileMap(rows.map((r) => r.user_id ?? '').filter(Boolean));
      return rows.map((r) => ({
        id: String(r.id),
        author: r.user_id ? people.get(r.user_id) ?? null : null,
        category: r.category,
        rating: r.rating,
        message: r.message,
        page: r.page ?? '',
        createdAt: r.created_at,
      }));
    },
    async setProfileVerified(userId, verified) {
      feature(await sb.rpc('set_profile_verified', { p_user: userId, p_verified: verified }), 'Verification');
    },
    async listMembers(search, offset) {
      const rows = feature(
        await sb.rpc('admin_list_members', { p_search: search.trim().slice(0, 80), p_limit: MEMBERS_PAGE, p_offset: Math.max(0, offset) }),
        'Members',
      ) as {
        id: string;
        username: string | null;
        full_name: string;
        avatar_url: string | null;
        email: string;
        location: string;
        is_verified: boolean;
        is_admin: boolean;
        creator_status: string | null;
        joined_at: string;
        post_count: number | string;
      }[];
      const list = rows ?? [];
      // Account status and admin role (Admin Panel migration). Older databases: everyone active, admins plain Admin.
      const status = new Map<string, MemberStatusRow>();
      if (list.length) {
        const res = await sb.rpc('admin_member_status', { p_ids: list.map((r) => r.id) });
        if (res.error && !missing(res.error)) throw toLotusError(res.error, 'Members');
        for (const st of (res.data ?? []) as MemberStatusRow[]) status.set(st.id, st);
      }
      return list.map((r) => {
        const st = status.get(r.id);
        const role = st?.admin_role === 'super_admin' ? 'super_admin' : r.is_admin ? 'admin' : null;
        return {
          id: r.id,
          username: r.username ?? '',
          fullName: r.full_name,
          avatarUrl: r.avatar_url,
          email: r.email,
          location: r.location,
          isVerified: r.is_verified,
          isAdmin: r.is_admin,
          creatorStatus: r.creator_status,
          joinedAt: r.joined_at,
          postCount: Number(r.post_count),
          adminRole: role,
          suspended: st?.suspended ?? false,
          suspendedReason: st?.suspended_reason ?? null,
          lastSignInAt: st?.last_sign_in_at ?? null,
        } satisfies AdminMember;
      });
    },
    async awardCourse(userId, { title, provider, progress }) {
      const t = title.trim();
      if (!t || t.length > 140) throw new LotusError('validation', 'Course title must be 1 to 140 characters.');
      const p = Math.round(Number(progress));
      if (!Number.isFinite(p) || p < 0 || p > 100) throw new LotusError('validation', 'Progress must be between 0 and 100.');
      check(await sb.from('user_courses').insert({ user_id: userId, title: t, provider: provider.trim().slice(0, 80), progress: p }));
    },
    async awardBadge(userId, { name, description }) {
      const n = name.trim();
      if (!n || n.length > 80) throw new LotusError('validation', 'Badge name must be 1 to 80 characters.');
      check(await sb.from('user_badges').insert({ user_id: userId, name: n, description: description.trim().slice(0, 300) }));
    },
    async removeCourse(id) {
      check(await sb.from('user_courses').delete().eq('id', id));
    },
    async removeBadge(id) {
      check(await sb.from('user_badges').delete().eq('id', id));
    },

    // ----- Admin Panel -----
    async getAdminStats() {
      const d = feature(await sb.rpc('admin_dashboard_stats'), 'Admin Dashboard') as Record<string, unknown>;
      const n = (k: string) => Number(d?.[k] ?? 0);
      return {
        totalMembers: n('totalMembers'),
        activeMembers: n('activeMembers'),
        suspendedMembers: n('suspendedMembers'),
        pendingApplications: n('pendingApplications'),
        underReviewApplications: n('underReviewApplications'),
        publishedPosts: n('publishedPosts'),
        hiddenPosts: n('hiddenPosts'),
        openReports: n('openReports'),
        websiteOnline: d?.websiteOnline !== false,
        generatedAt: String(d?.generatedAt ?? new Date().toISOString()),
      };
    },
    async getWebsiteStatus() {
      return toWebsiteStatus(feature(await sb.rpc('admin_website_status'), 'Website settings'));
    },
    async setWebsiteOnline(online) {
      return toWebsiteStatus(feature(await sb.rpc('set_website_online', { p_online: online }), 'Website settings'));
    },
    async setAdminRole(userId, role) {
      feature(await sb.rpc('set_admin_role', { p_user: userId, p_role: oneOf(role, ['none', 'admin', 'super_admin'] as const, 'role') }), 'Admin roles');
    },
    async setMemberSuspended(userId, suspended, reason) {
      const why = (reason ?? '').trim();
      if (suspended && !why) throw new LotusError('validation', 'Please give a reason for the suspension.');
      if (why.length > 500) throw new LotusError('validation', 'The reason can be at most 500 characters.');
      feature(await sb.rpc('set_member_suspended', { p_user: userId, p_suspended: suspended, p_reason: why || null }), 'Suspension');
    },
    async listAdminPosts(filter, search, before) {
      const size = 30;
      // Administrators can read every post, hidden ones included (RLS "posts: audience and moderation").
      let q = sb
        .from('posts')
        .select('id, author_id, content, image_urls, visibility, created_at, edited_at, hidden_at')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(size + 1);
      if (filter === 'published') q = q.is('hidden_at', null);
      if (filter === 'hidden') q = q.not('hidden_at', 'is', null);
      const text = search.trim().slice(0, 80);
      if (text) q = q.ilike('content', `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
      const c = decodeCursor(before);
      if (c) q = q.or(olderThan(c));
      const { rows, next } = pageOf(feature(await q, 'Content') as AdminPostRow[], size);
      const people = await profileMap(rows.map((r) => r.author_id));
      return {
        olderCursor: next,
        posts: rows.map((r) => ({
          id: r.id,
          author: people.get(r.author_id) ?? unknownMember(r.author_id),
          content: r.content ?? '',
          imageUrls: r.image_urls ?? [],
          visibility: (r.visibility ?? 'public') as PostVisibility,
          createdAt: r.created_at,
          editedAt: r.edited_at ?? null,
          hiddenAt: r.hidden_at ?? null,
        })),
      };
    },
  };
  return api;
}

type MemberStatusRow = {
  id: string;
  admin_role: string | null;
  suspended: boolean;
  suspended_reason: string | null;
  last_sign_in_at: string | null;
};

type AdminPostRow = {
  id: string;
  author_id: string;
  content: string | null;
  image_urls: string[] | null;
  visibility: string | null;
  created_at: string;
  edited_at: string | null;
  hidden_at: string | null;
};

function toWebsiteStatus(d: unknown): WebsiteStatus {
  const r = (d ?? {}) as Record<string, unknown>;
  const by = r.changedBy as { id?: string; username?: string | null; fullName?: string } | null | undefined;
  return {
    online: r.online !== false,
    changedAt: typeof r.changedAt === 'string' ? r.changedAt : null,
    changedBy: by?.id ? { id: by.id, username: by.username ?? null, fullName: by.fullName || 'LOTUS member' } : null,
    canChange: r.canChange === true,
  };
}

type SettingsRow = {
  notify_comments: boolean;
  notify_reactions: boolean;
  notify_shares: boolean;
  notify_friend_requests: boolean;
  allow_messages_from: 'everyone' | 'friends';
  present_address_visibility?: 'everyone' | 'friends' | 'only_me';
  about_visibility?: 'everyone' | 'friends' | 'only_me';
  soulmates_visibility?: 'everyone' | 'friends' | 'only_me';
};
const toSettings = (r: SettingsRow): UserSettings => ({
  notifyComments: r.notify_comments,
  notifyReactions: r.notify_reactions,
  notifyShares: r.notify_shares,
  notifyFriendRequests: r.notify_friend_requests,
  allowMessagesFrom: r.allow_messages_from,
  presentAddressVisibility: r.present_address_visibility ?? 'friends',
  aboutVisibility: r.about_visibility ?? 'only_me',
  soulmatesVisibility: r.soulmates_visibility ?? 'only_me',
});

const toRsvp = (r: unknown): EventRsvp => {
  const o = (r ?? {}) as { going?: number; interested?: number; mine?: string | null };
  return { going: Number(o.going ?? 0), interested: Number(o.interested ?? 0), mine: o.mine === 'going' || o.mine === 'interested' ? o.mine : null };
};

type ReportRow = {
  id: string;
  reporter_id: string;
  target_type: ContentReport['targetType'];
  target_id: string;
  reason: ContentReport['reason'];
  details: string;
  snapshot: { author_id?: string; text?: string; media?: unknown; username?: string } | null;
  status: ContentReport['status'];
  resolution: string | null;
  reviewed_at: string | null;
  created_at: string;
};

type AuditRow = {
  id: number | string;
  actor_id: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
};

type AnnouncementRow = {
  id: string;
  title: string;
  body?: string;
  image_url: string;
  link_url: string;
  kind?: 'announcement' | 'advertisement';
  active: boolean;
  pinned?: boolean;
  starts_at?: string | null;
  ends_at?: string | null;
  created_at: string;
  placement?: string | null;
  campaign_id?: string | null;
};
const toAnnouncement = (r: AnnouncementRow): AnnouncementRecord => ({
  id: String(r.id),
  title: r.title,
  body: r.body ?? '',
  imageUrl: r.image_url ?? '',
  linkUrl: r.link_url ?? '',
  kind: r.kind ?? 'announcement',
  active: r.active,
  pinned: r.pinned ?? false,
  startsAt: r.starts_at ?? null,
  endsAt: r.ends_at ?? null,
  createdAt: r.created_at,
  placement: r.placement === 'feed' ? 'feed' : 'right_rail',
  // undefined before database file 11 (no column), so saving never sends it.
  campaignId: r.campaign_id === undefined ? undefined : r.campaign_id,
});
