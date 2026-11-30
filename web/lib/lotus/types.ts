/**
 * Shared data types for the signed-in LOTUS app (Feed and Profile modules).
 * Both data sources (Supabase and the local demo store) return these shapes.
 */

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

export interface Profile extends ProfileSummary {
  email: string;
  coverUrl: string | null;
  bio: string;
  role: string;
  location: string;
  website: string;
  joinedAt: string;
}

export type ProfilePatch = Partial<
  Pick<Profile, 'fullName' | 'username' | 'avatarUrl' | 'coverUrl' | 'bio' | 'role' | 'location' | 'website'>
>;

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
}

export interface Comment {
  id: string;
  postId: string;
  author: ProfileSummary;
  content: string;
  createdAt: string;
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
}

export interface Announcement {
  id: string;
  imageUrl: string;
  title: string;
  linkUrl: string;
}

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

export interface NotificationItem {
  id: string;
  actor: ProfileSummary | null;
  text: string;
  postId: string | null;
  read: boolean;
  createdAt: string;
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
}
