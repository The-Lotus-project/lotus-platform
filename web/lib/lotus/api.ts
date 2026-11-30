import type {
  ActivityItem,
  Announcement,
  Badge,
  Certificate,
  Comment,
  Community,
  Course,
  DailyActivity,
  EventItem,
  FeedPage,
  Friend,
  FriendStatus,
  MarketCategory,
  NewPostInput,
  NotificationItem,
  Post,
  Profile,
  ProfilePatch,
  ProfileStats,
  ReactionType,
  SearchResults,
  Skill,
} from './types';

export type ImageBucket = 'avatars' | 'covers' | 'post-images' | 'certificates';

/**
 * Everything the Feed and Profile modules need from the backend.
 * Implemented by `supabaseApi.ts`; the screens only use this interface.
 */
export interface LotusApi {
  readonly mode: 'supabase';

  // session
  getSessionUserId(): Promise<string | null>;
  signOut(): Promise<void>;

  // profiles
  getProfileById(id: string): Promise<Profile | null>;
  getProfileByUsername(username: string): Promise<Profile | null>;
  updateProfile(patch: ProfilePatch): Promise<Profile>;
  uploadImage(bucket: ImageBucket, file: File): Promise<string>;
  getProfileStats(userId: string): Promise<ProfileStats>;

  // posts
  listFeed(opts: { cursor?: string | null; limit?: number; authorId?: string }): Promise<FeedPage>;
  getPost(id: string): Promise<Post | null>;
  createPost(input: NewPostInput): Promise<Post>;
  updatePost(id: string, content: string): Promise<void>;
  deletePost(id: string): Promise<void>;
  setReaction(postId: string, type: ReactionType | null): Promise<void>;
  listComments(postId: string): Promise<Comment[]>;
  addComment(postId: string, content: string): Promise<Comment>;
  deleteComment(id: string): Promise<void>;
  sharePost(postId: string): Promise<void>;

  // right column and sidebar widgets
  listEvents(): Promise<EventItem[]>;
  listCommunities(): Promise<Community[]>;
  setCommunityMembership(communityId: string, join: boolean): Promise<void>;
  listMarketCategories(): Promise<MarketCategory[]>;
  getAnnouncement(): Promise<Announcement | null>;
  getDailyActivity(): Promise<DailyActivity>;
  updateDailyActivity(patch: Partial<Omit<DailyActivity, 'day'>>): Promise<DailyActivity>;

  // profile sections
  listSkills(userId: string): Promise<Skill[]>;
  saveSkill(skill: Omit<Skill, 'id' | 'userId'> & { id?: string }): Promise<Skill>;
  deleteSkill(id: string): Promise<void>;
  listCertificates(userId: string): Promise<Certificate[]>;
  saveCertificate(cert: Omit<Certificate, 'id' | 'userId'> & { id?: string }): Promise<Certificate>;
  deleteCertificate(id: string): Promise<void>;
  listFriends(userId: string): Promise<Friend[]>;
  getFriendStatus(otherId: string): Promise<FriendStatus>;
  sendFriendRequest(otherId: string): Promise<void>;
  respondFriendRequest(otherId: string, accept: boolean): Promise<void>;
  removeFriend(otherId: string): Promise<void>;
  listCourses(userId: string): Promise<Course[]>;
  listBadges(userId: string): Promise<Badge[]>;
  listActivity(userId: string): Promise<ActivityItem[]>;

  // header
  listNotifications(): Promise<NotificationItem[]>;
  markNotificationsRead(): Promise<void>;
  getUnreadCounts(): Promise<{ notifications: number; messages: number }>;
  search(query: string): Promise<SearchResults>;
}
