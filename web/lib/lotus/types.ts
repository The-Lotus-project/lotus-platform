/**
 * Shared data types for the signed-in LOTUS app (Feed and Profile modules).
 * Both data sources (Supabase and the local demo store) return these shapes.
 */

import type { PostVisibility, ReportReason, ReportTarget } from './validation';
export type { PostVisibility, ReportReason, ReportTarget } from './validation';

export type ReactionType = 'namaste' | 'like' | 'love' | 'wow' | 'om' | 'lotus';

export const REACTIONS: { type: ReactionType; emoji: string; label: string; color: string }[] = [
  { type: 'like', emoji: '👍', label: 'Like', color: '#1877f2' },
  { type: 'love', emoji: '❤', label: 'Love', color: '#f02849' },
  { type: 'wow', emoji: '😲', label: 'Wow', color: '#ffd24a' },
  { type: 'om', emoji: 'ॐ', label: 'Om', color: '#8e5cc9' },
  { type: 'lotus', emoji: '🪷', label: 'Lotus', color: '#f47b20' },
  { type: 'namaste', emoji: '🙏', label: 'Namaste', color: '#ffb36b' },
];

export interface ProfileSummary {
  id: string;
  username: string;
  fullName: string;
  avatarUrl: string | null;
  isVerified: boolean;
}

export const MARITAL_STATUSES = ['Single', 'Married', 'Divorced', 'Widowed', 'Prefer not to say'] as const;
export type MaritalStatus = (typeof MARITAL_STATUSES)[number];

export interface Profile extends ProfileSummary {
  email: string;
  coverUrl: string | null;
  bio: string;
  role: string;
  location: string;
  website: string;
  /** Up to 5 links shown on the profile (http/https). */
  links: string[];
  /** '' when the member has not chosen one. */
  maritalStatus: MaritalStatus | '';
  joinedAt: string;
  /**
   * What the viewer may see of this profile (the owner chooses in Profile settings).
   * Missing = everything (before the 13 Dec database update).
   */
  access?: { about: boolean; soulmates: boolean };
}

export type ProfilePatch = Partial<
  Pick<Profile, 'fullName' | 'username' | 'avatarUrl' | 'coverUrl' | 'bio' | 'role' | 'location' | 'website' | 'links' | 'maritalStatus'>
> & {
  /** Chosen from PROFILE_ROLES (at most MAX_ROLES); saved as "Devotee, Student". */
  roles?: string[];
};

/** The roles a member can pick for their profile (Profile → Edit → Role). */
export const PROFILE_ROLES = [
  'Devotee',
  'Sannyasi',
  'Vanaprasthi (Retired)',
  'Bhaktisasthi',
  'Philosopher',
  'Guru',
  'President',
  'King',
  'Queen',
  'Prince',
  'Princess',
  'Leader',
  'Minister',
  'Student',
  'Teacher',
  'Government Official',
  'Judge',
  'MLA',
  'Householder',
  'Housewife',
  'Yogi (Meditator)',
  'Brahmana',
  'Defender',
  'Worker',
  'Artist & Creator',
] as const;
export const MAX_ROLES = 3;
/** Splits the stored role text ("Devotee, Student") into the chosen roles. */
export const parseRoles = (role: string) =>
  role
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean);

export interface Post {
  id: string;
  author: ProfileSummary;
  content: string;
  imageUrls: string[];
  createdAt: string;
  reactionCounts: Partial<Record<ReactionType, number>>;
  reactionTotal: number;
  myReaction: ReactionType | null;
  commentCount: number;
  shareCount: number;
  /** Who can see it. Older rows without the column are 'public'. */
  visibility: PostVisibility;
  /** Set when the author changed the text or photos after posting. */
  editedAt: string | null;
  /** Hidden by a moderator: only the author (and admins) still see it. */
  isHidden: boolean;
  /** A video post (instead of photos); '' when there is none. */
  videoUrl: string;
}

export interface Comment {
  id: string;
  postId: string;
  /** The comment this one replies to (replies are one level deep). */
  parentId: string | null;
  author: ProfileSummary;
  content: string;
  createdAt: string;
  editedAt: string | null;
}

export interface CommentPage {
  /** Oldest first, the order they are read in. */
  comments: Comment[];
  /** Pass to load older comments; null when there are none. */
  olderCursor: string | null;
}

export interface FeedPage {
  posts: Post[];
  nextCursor: string | null;
}

export interface EventItem {
  id: string;
  title: string;
  subtitle: string;
  startsAt: string;
  timeLabel: string;
  imageUrl: string;
}

export interface Community {
  id: string;
  name: string;
  imageUrl: string;
  memberCount: number;
  joined: boolean;
}

export interface MarketCategory {
  id: string;
  name: string;
  imageUrl: string;
  /** The shop owner who added it (null for categories made by LOTUS admins). */
  createdBy?: string | null;
}

export interface Announcement {
  id: string;
  imageUrl: string;
  title: string;
  linkUrl: string;
  body?: string;
  kind?: 'announcement' | 'advertisement';
}

/** Full announcement record, for the Admin Dashboard. */
export interface AnnouncementRecord extends Announcement {
  body: string;
  kind: 'announcement' | 'advertisement';
  active: boolean;
  pinned: boolean;
  startsAt: string | null;
  endsAt: string | null;
  createdAt: string;
  /** Where an advertisement shows: the right sidebar (max 3) or the main feed (database file 11). */
  placement?: 'right_rail' | 'feed';
  /** Advertising campaign it belongs to (database file 11). */
  campaignId?: string | null;
}

export type AnnouncementInput = Omit<AnnouncementRecord, 'id' | 'createdAt'>;

export interface DailyActivity {
  day: string;
  chantRounds: number;
  readChapters: number;
  sevaDone: number;
}

export const DAILY_GOALS = { chantRounds: 16, readChapters: 1, sevaDone: 1 } as const;

export type SkillLevel = 'Learning' | 'Beginner' | 'Intermediate' | 'Advanced';
export const SKILL_LEVELS: SkillLevel[] = ['Learning', 'Beginner', 'Intermediate', 'Advanced'];

export type SkillIcon =
  | 'computer'
  | 'communication'
  | 'leadership'
  | 'teamwork'
  | 'problem'
  | 'design'
  | 'data'
  | 'other';

export interface Skill {
  id: string;
  userId: string;
  name: string;
  level: SkillLevel;
  icon: SkillIcon;
}

export interface Certificate {
  id: string;
  userId: string;
  title: string;
  issuer: string;
  level: SkillLevel;
  status: 'Completed' | 'In progress';
  imageUrl: string | null;
}

export type FriendStatus = 'none' | 'friends' | 'request_sent' | 'request_received' | 'self';

export interface Friend {
  profile: ProfileSummary;
  status: 'friends' | 'request_sent' | 'request_received';
}

export interface Course {
  id: string;
  title: string;
  provider: string;
  progress: number;
}

export interface Badge {
  id: string;
  name: string;
  description: string;
  icon: string;
  earnedAt: string;
}

export interface ActivityItem {
  id: string;
  kind: 'post' | 'comment' | 'reaction' | 'friend' | 'community';
  text: string;
  createdAt: string;
  postId?: string;
}

export type NotificationType = 'comment' | 'reply' | 'reaction' | 'share' | 'friend_request' | 'friend_accept' | 'moderation' | 'system';

export interface NotificationItem {
  id: string;
  actor: ProfileSummary | null;
  type: NotificationType;
  text: string;
  postId: string | null;
  /** A page on this site to open (always starts with "/"), when there is no post. */
  link: string | null;
  read: boolean;
  createdAt: string;
  /** Pass as `before` to load the notifications older than this one. */
  cursor: string;
}

export interface ProfileStats {
  posts: number;
  reactionsReceived: number;
  comments: number;
  friends: number;
  chantRoundsToday: number;
  chantStreakDays: number;
}

export interface SearchResults {
  people: ProfileSummary[];
  posts: Post[];
}

export interface NewPostInput {
  content: string;
  files: File[];
  /** One video instead of photos (Create → Post → Video). */
  video?: File | null;
  visibility?: PostVisibility;
}

export interface Story {
  id: string;
  imageUrl: string;
  caption: string;
  createdAt: string;
  /** Only filled in for your own stories. */
  viewCount?: number;
  /** Background audio (the author's own file or a LOTUS library track); '' for none. */
  audioUrl?: string;
}

export interface StoryViewer {
  viewer: ProfileSummary;
  viewedAt: string;
}

/** All live stories of one member, oldest first (the order they are played). */
export interface StoryGroup {
  author: ProfileSummary;
  stories: Story[];
}

export type FeedbackCategory = 'idea' | 'problem' | 'praise' | 'other';

export interface FeedbackInput {
  category: FeedbackCategory;
  rating: number | null;
  message: string;
  page: string;
}

/* ---------- Content Creator applications ---------- */

export const SPIRITUAL_INTERESTS = [
  'Vedic Knowledge',
  'Bhagavad Gita',
  'Srimad Bhagavatam',
  'Bhakti Yoga',
  'Vedic Culture',
  'Meditation & Yoga',
  'Spiritual Education',
  'Kirtan & Bhajan',
] as const;

export const CONTENT_CATEGORIES = [
  'Articles',
  'Educational Content',
  'Spiritual Videos',
  'Devotional Music',
  'Scriptural Discussions',
  'Personal Experiences',
  'Community Activities',
  'Government & Public Awareness',
] as const;

export const CONTENT_SOURCES = [
  'Vedic Scriptures',
  'Authentic Books',
  'Official Government Websites',
  'Academic Research',
  'Verified Educational Sources',
  'Personal Experience',
  'Original Content',
] as const;

/** Section 5 – every one must be ticked before the application can be sent. */
export const CREATOR_DECLARATIONS = [
  'I agree to publish authentic and truthful content.',
  'I will not publish fake news, misinformation, or fabricated information.',
  'I will not publish harmful, abusive, or inappropriate content.',
  "I will respect all communities and LOTUS's spiritual values.",
  'I will respect copyright and intellectual property rights.',
  "I agree to follow LOTUS's Community Guidelines and Terms of Service.",
] as const;

export const CREATOR_MOTIVATION_MAX = 500;

export type CreatorApplicationStatus = 'pending' | 'under_review' | 'approved' | 'rejected';

export const CREATOR_STATUS_LABELS: Record<CreatorApplicationStatus, string> = {
  pending: 'Pending',
  under_review: 'Under Review',
  approved: 'Approved',
  rejected: 'Rejected',
};

export interface CreatorApplication {
  id: string;
  userId: string;
  /** Joined from profiles for the admin list; null when the profile is gone. */
  applicant: ProfileSummary | null;
  fullName: string;
  username: string;
  email: string;
  country: string;
  stateCity: string;
  spiritualInterests: string[];
  contentCategories: string[];
  contentSources: string[];
  motivation: string;
  status: CreatorApplicationStatus;
  rejectionReason: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreatorApplicationInput {
  country: string;
  stateCity: string;
  spiritualInterests: string[];
  contentCategories: string[];
  contentSources: string[];
  motivation: string;
  declarationsAccepted: boolean;
  accuracyConfirmed: boolean;
}

/** What the signed-in member may do with the + button. */
export interface CreatorAccess {
  isAdmin: boolean;
  /** 'super_admin' or 'admin' for administrators, otherwise null. */
  adminRole: AdminRole | null;
  canPublish: boolean;
  /** The member's latest application, if any. */
  application: CreatorApplication | null;
}

/* ---------- Communities ---------- */

export interface CommunityDetail extends Community {
  description: string;
  createdAt: string | null;
}

export interface CommunityInput {
  name: string;
  description: string;
  imageUrl: string;
}

export interface CommunityPost {
  id: string;
  communityId: string;
  author: ProfileSummary;
  content: string;
  createdAt: string;
}

/* ---------- Vedic Calendar ---------- */

export const EVENT_CATEGORIES = ['Festival', 'Ekadashi', 'Appearance Day', 'Disappearance Day', 'Kirtan', 'Class', 'Yatra', 'Other'] as const;
export type EventCategory = (typeof EVENT_CATEGORIES)[number];

export interface CalendarEvent extends EventItem {
  description: string;
  location: string;
  category: string;
}

export interface EventInput {
  title: string;
  subtitle: string;
  description: string;
  location: string;
  category: EventCategory;
  startsAt: string;
  timeLabel: string;
  imageUrl: string;
}

/* ---------- Marketplace ---------- */

export const LISTING_CONDITIONS = ['New', 'Like new', 'Used', 'Handmade'] as const;
export type ListingCondition = (typeof LISTING_CONDITIONS)[number];
export const LISTING_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP'] as const;
export type ListingCurrency = (typeof LISTING_CURRENCIES)[number];
export type ListingStatus = 'active' | 'sold' | 'hidden';
export type ListingSort = 'newest' | 'price_asc' | 'price_desc';

export interface Listing {
  id: string;
  seller: ProfileSummary;
  categoryId: string | null;
  title: string;
  description: string;
  price: number;
  currency: ListingCurrency;
  condition: ListingCondition;
  location: string;
  imageUrls: string[];
  status: ListingStatus;
  saved: boolean;
  createdAt: string;
}

export interface ListingInput {
  categoryId: string | null;
  title: string;
  description: string;
  price: number;
  currency: ListingCurrency;
  condition: ListingCondition;
  location: string;
  imageUrls: string[];
  status: ListingStatus;
}

export interface ListingQuery {
  categoryId?: string | null;
  search?: string;
  sort?: ListingSort;
  sellerId?: string;
  savedOnly?: boolean;
}

/* ---------- Reels ---------- */

export interface Reel {
  id: string;
  author: ProfileSummary;
  videoUrl: string;
  caption: string;
  createdAt: string;
  /** Audio added when it was published (own file or LOTUS library); '' for the video's own sound. */
  audioUrl?: string;
  /** True when the added audio is already mixed into the video file (16 Dec): play the video's sound only. */
  audioMixed?: boolean;
  /** Reactions, the same six as on posts (16 Dec). Older likes count as "like". */
  reactionCounts: Partial<Record<ReactionType, number>>;
  reactionTotal: number;
  myReaction: ReactionType | null;
  commentCount: number;
  /** Saved by the signed-in member (Settings > Reels settings > Saved reels). */
  saved: boolean;
}

export interface ReelComment {
  id: string;
  reelId: string;
  author: ProfileSummary;
  body: string;
  createdAt: string;
}

/* ---------- Messenger ---------- */

export interface Conversation {
  id: string;
  other: ProfileSummary;
  lastMessage: string;
  lastAt: string;
  unread: number;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  /** A displayable URL (short-lived signed URL for private attachments). */
  imageUrl: string | null;
  createdAt: string;
}

export interface MessagePage {
  /** Oldest first. */
  messages: Message[];
  /** Pass as `before` to load earlier messages; null at the start of the conversation. */
  olderCursor: string | null;
}

/* ---------- Daily activity history ---------- */

export interface DailyHistory {
  days: DailyActivity[];
  chantStreak: number;
}

/* ---------- Events: RSVPs ---------- */

export type RsvpStatus = 'going' | 'interested';

export interface EventRsvp {
  going: number;
  interested: number;
  mine: RsvpStatus | null;
}

/* ---------- Safety: blocks, reports, moderation ---------- */

export interface ReportInput {
  targetType: ReportTarget;
  targetId: string;
  reason: ReportReason;
  details?: string;
}

export type ReportStatus = 'open' | 'reviewing' | 'actioned' | 'dismissed';
export type ModerationAction = 'none' | 'hide' | 'unhide' | 'delete';

export interface ContentReport {
  id: string;
  reporter: ProfileSummary | null;
  targetType: ReportTarget;
  targetId: string;
  reason: ReportReason;
  details: string;
  /** What the item said when it was reported. */
  snapshot: { authorId?: string; text?: string; media?: unknown; username?: string };
  status: ReportStatus;
  resolution: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface AuditEntry {
  id: string;
  actor: ProfileSummary | null;
  action: string;
  targetType: string;
  targetId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface AuditPage {
  entries: AuditEntry[];
  olderCursor: string | null;
}

export interface FeedbackEntry {
  id: string;
  author: ProfileSummary | null;
  category: FeedbackCategory;
  rating: number | null;
  message: string;
  page: string;
  createdAt: string;
}

/** A row in Admin > Members. `email` is only ever returned to administrators. */
export interface AdminMember {
  id: string;
  username: string;
  fullName: string;
  avatarUrl: string | null;
  email: string;
  location: string;
  isVerified: boolean;
  isAdmin: boolean;
  creatorStatus: string | null;
  joinedAt: string;
  postCount: number;
  /** 'super_admin', 'admin' or null for ordinary members. */
  adminRole: AdminRole | null;
  suspended: boolean;
  suspendedReason: string | null;
  lastSignInAt: string | null;
}

/* ---------- Admin Panel ---------- */

export type AdminRole = 'super_admin' | 'admin';

export const ADMIN_ROLE_LABELS: Record<AdminRole, string> = { super_admin: 'Super Admin', admin: 'Admin' };

/** Admin Dashboard figures, counted in the database at the moment they are asked for. */
export interface AdminStats {
  totalMembers: number;
  /** Not suspended and signed in during the last 30 days. */
  activeMembers: number;
  suspendedMembers: number;
  pendingApplications: number;
  underReviewApplications: number;
  /** Posts not hidden by a moderator. */
  publishedPosts: number;
  hiddenPosts: number;
  openReports: number;
  websiteOnline: boolean;
  generatedAt: string;
}

/** Main Website Switch, as shown in Admin > Settings. */
export interface WebsiteStatus {
  online: boolean;
  changedAt: string | null;
  changedBy: { id: string; username: string | null; fullName: string } | null;
  /** Only a Super Admin may turn the website on or off. */
  canChange: boolean;
}

export type AdminPostFilter = 'all' | 'published' | 'hidden';

/** A post as administrators see it in Admin > Content. */
export interface AdminPost {
  id: string;
  author: ProfileSummary | null;
  content: string;
  imageUrls: string[];
  visibility: PostVisibility;
  createdAt: string;
  editedAt: string | null;
  hiddenAt: string | null;
}

export interface AdminPostPage {
  posts: AdminPost[];
  olderCursor: string | null;
}

export interface CourseInput {
  title: string;
  provider: string;
  progress: number;
}

export interface BadgeInput {
  name: string;
  description: string;
}

/* ---------- Member settings ---------- */

export interface UserSettings {
  notifyComments: boolean;
  notifyReactions: boolean;
  notifyShares: boolean;
  notifyFriendRequests: boolean;
  allowMessagesFrom: 'everyone' | 'friends';
  /** Who can see my Present Address: every member, only my Soulmates (default) or only me. */
  presentAddressVisibility: 'everyone' | 'friends' | 'only_me';
  /** Who can see my About tab (Basic Info, skills, certificates, communities). Default: only me. */
  aboutVisibility: Visibility;
  /** Who can see my Soulmate list. Default: only me. */
  soulmatesVisibility: Visibility;
}
export type Visibility = 'everyone' | 'friends' | 'only_me';

export const DEFAULT_SETTINGS: UserSettings = {
  notifyComments: true,
  notifyReactions: true,
  notifyShares: true,
  notifyFriendRequests: true,
  allowMessagesFrom: 'everyone',
  presentAddressVisibility: 'friends',
  aboutVisibility: 'only_me',
  soulmatesVisibility: 'only_me',
};

/** What an administrator can pin to the right sidebar. */
export type FeaturedKind = 'community' | 'event' | 'listing';
export interface FeaturedItem {
  kind: FeaturedKind;
  itemId: string;
}
