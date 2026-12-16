import type {
  ActivityItem,
  AnnouncementInput,
  AnnouncementRecord,
  AuditPage,
  CommentPage,
  ContentReport,
  EventRsvp,
  FeedbackEntry,
  MessagePage,
  ModerationAction,
  ReportInput,
  ReportStatus,
  ReportTarget,
  RsvpStatus,
  StoryViewer,
  UserSettings,
  CalendarEvent,
  CommunityDetail,
  CommunityInput,
  CommunityPost,
  Conversation,
  DailyHistory,
  EventInput,
  Listing,
  ListingInput,
  ListingQuery,
  Message,
  ProfileSummary,
  Reel,
  ReelComment,
  Announcement,
  Badge,
  Certificate,
  Comment,
  Community,
  AdminMember,
  AdminPostFilter,
  AdminPostPage,
  AdminRole,
  AdminStats,
  WebsiteStatus,
  BadgeInput,
  Course,
  CourseInput,
  CreatorAccess,
  CreatorApplication,
  CreatorApplicationInput,
  CreatorApplicationStatus,
  DailyActivity,
  EventItem,
  FeedPage,
  FeedbackInput,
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
  StoryGroup,
  FeaturedItem,
  FeaturedKind,
} from './types';

export type ImageBucket = 'avatars' | 'covers' | 'post-images' | 'certificates' | 'stories' | 'market-images' | 'reels';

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
  /** Newest comments first page; `before` loads older ones. Returned oldest first. */
  listComments(postId: string, opts?: { before?: string | null; limit?: number }): Promise<CommentPage>;
  /** `parentId` makes it a reply (replies are one level deep). */
  addComment(postId: string, content: string, parentId?: string | null): Promise<Comment>;
  updateComment(id: string, content: string): Promise<Comment>;
  /** Your own comment, or any comment on your post. */
  deleteComment(id: string): Promise<void>;
  /** Counted once per member. Returns the new share count. */
  sharePost(postId: string): Promise<number>;

  // stories (Newsfeed) and feedback
  listStories(): Promise<StoryGroup[]>;
  /** audioUrl: from uploadAudio() or a LOTUS library track (needs database file 13). */
  addStory(file: File, caption?: string, audioUrl?: string): Promise<void>;
  deleteStory(id: string): Promise<void>;
  /** Records that you saw someone else's story (no-op for your own). */
  markStoryViewed(id: string): Promise<void>;
  /** Who saw one of your stories. */
  listStoryViewers(id: string): Promise<StoryViewer[]>;
  sendFeedback(input: FeedbackInput): Promise<void>;

  // right column and sidebar widgets
  listEvents(): Promise<EventItem[]>;
  listCommunities(): Promise<Community[]>;
  setCommunityMembership(communityId: string, join: boolean): Promise<void>;
  listMarketCategories(): Promise<MarketCategory[]>;
  getAnnouncement(): Promise<Announcement | null>;
  /** Live advertisements (at most three) for the right sidebar. */
  listAds(): Promise<Announcement[]>;
  /** Marketplace listings an administrator pinned to the right sidebar. */
  listFeaturedListings(): Promise<Listing[]>;
  /** Everything pinned to the right sidebar (Admin Panel). */
  listFeatured(): Promise<FeaturedItem[]>;
  /** Administrators only (checked in the database). */
  setFeatured(kind: FeaturedKind, itemId: string, featured: boolean): Promise<void>;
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
  /** Removes one item from your own Activity (the post, comment or reaction itself stays). */
  removeActivity(itemKey: string): Promise<void>;
  /** Communities a member belongs to (memberships are visible to signed-in members). */
  listMemberCommunities(userId: string): Promise<Community[]>;

  // header
  /** Newest first. `before` is a NotificationItem.cursor. */
  listNotifications(opts?: { before?: string | null; limit?: number }): Promise<NotificationItem[]>;
  deleteNotification(id: string): Promise<void>;
  /** Calls `onChange` when a notification arrives (realtime). Returns the unsubscribe function. */
  subscribeToNotifications(onChange: () => void): () => void;
  markNotificationsRead(): Promise<void>;
  getUnreadCounts(): Promise<{ notifications: number; messages: number }>;
  search(query: string): Promise<SearchResults>;

  // content creator applications
  /** Admin flag, publishing permission and the member's latest application. */
  getCreatorAccess(): Promise<CreatorAccess>;
  submitCreatorApplication(input: CreatorApplicationInput): Promise<CreatorApplication>;
  /** Admins only (enforced by RLS). */
  listCreatorApplications(status?: CreatorApplicationStatus): Promise<CreatorApplication[]>;
  /** Admins only (enforced in the database function). Sends the member an in-app notification on approve/reject. */
  reviewCreatorApplication(id: string, status: CreatorApplicationStatus, reason?: string): Promise<void>;

  // notifications page
  markNotificationRead(id: string): Promise<void>;

  // communities
  listAllCommunities(search?: string): Promise<Community[]>;
  getCommunity(id: string): Promise<CommunityDetail | null>;
  saveCommunity(input: CommunityInput & { id?: string }): Promise<CommunityDetail>;
  deleteCommunity(id: string): Promise<void>;
  listCommunityMembers(id: string): Promise<ProfileSummary[]>;
  listCommunityPosts(id: string): Promise<CommunityPost[]>;
  addCommunityPost(id: string, content: string): Promise<CommunityPost>;
  deleteCommunityPost(postId: string): Promise<void>;

  // Vedic calendar
  listEventsBetween(fromIso: string, toIso: string): Promise<CalendarEvent[]>;
  getEvent(id: string): Promise<CalendarEvent | null>;
  saveEvent(input: EventInput & { id?: string }): Promise<CalendarEvent>;
  deleteEvent(id: string): Promise<void>;

  // marketplace
  listAllMarketCategories(): Promise<MarketCategory[]>;
  /** Approved shop owners and LOTUS administrators (enforced by RLS). */
  addMarketCategory(name: string, imageUrl: string): Promise<MarketCategory>;
  listListings(query: ListingQuery): Promise<Listing[]>;
  getListing(id: string): Promise<Listing | null>;
  saveListing(input: ListingInput & { id?: string }): Promise<Listing>;
  deleteListing(id: string): Promise<void>;
  setListingSaved(id: string, saved: boolean): Promise<void>;

  // reels
  /** `savedOnly`: the signed-in member's saved reels, most recently saved first. */
  listReels(opts?: { authorId?: string; savedOnly?: boolean }): Promise<Reel[]>;
  /** `audioMixed`: the added audio is already mixed into the file (with its volume). */
  createReel(file: File, caption: string, audioUrl?: string, audioMixed?: boolean): Promise<void>;
  deleteReel(id: string): Promise<void>;
  /** The author changes the description (caption). */
  updateReelCaption(id: string, caption: string): Promise<void>;
  /** One reaction per member per reel; null removes it. */
  setReelReaction(id: string, type: ReactionType | null): Promise<void>;
  setReelSaved(id: string, saved: boolean): Promise<void>;
  listReelComments(reelId: string): Promise<ReelComment[]>;
  addReelComment(reelId: string, body: string): Promise<ReelComment>;
  deleteReelComment(id: string): Promise<void>;

  // messenger
  listConversations(): Promise<Conversation[]>;
  startConversation(otherUserId: string): Promise<string>;
  getConversation(id: string): Promise<Conversation | null>;
  /** Latest messages first page; `before` loads earlier ones. Returned oldest first. */
  listMessages(conversationId: string, opts?: { before?: string | null; limit?: number }): Promise<MessagePage>;
  /** Realtime: calls `onMessage` for each new message in the conversation. Returns the unsubscribe function. */
  subscribeToMessages(conversationId: string, onMessage: (m: Message) => void): () => void;
  sendMessage(conversationId: string, body: string, image?: File | null): Promise<Message>;
  markConversationRead(conversationId: string): Promise<void>;

  // daily activity
  getDailyHistory(days: number): Promise<DailyHistory>;

  // settings
  changePassword(newPassword: string): Promise<void>;
  changeEmail(newEmail: string): Promise<void>;
  signOutEverywhere(): Promise<void>;
  getSettings(): Promise<UserSettings>;
  saveSettings(patch: Partial<UserSettings>): Promise<UserSettings>;
  /** Permanently deletes the account through the server (needs SUPABASE_SERVICE_ROLE_KEY there). */
  deleteAccount(confirmation: string): Promise<void>;

  // events: RSVP
  getEventRsvp(eventId: string): Promise<EventRsvp>;
  setEventRsvp(eventId: string, status: RsvpStatus | null): Promise<EventRsvp>;

  // safety
  reportContent(input: ReportInput): Promise<void>;
  blockMember(memberId: string): Promise<void>;
  unblockMember(memberId: string): Promise<void>;
  isBlocked(memberId: string): Promise<boolean>;
  listBlocked(): Promise<ProfileSummary[]>;

  // admin (each call is also checked in the database)
  listReports(status?: ReportStatus): Promise<ContentReport[]>;
  resolveReport(id: string, status: ReportStatus, action?: ModerationAction, note?: string): Promise<void>;
  moderateContent(type: ReportTarget, id: string, action: Exclude<ModerationAction, 'none'>, note?: string): Promise<void>;
  listAuditLog(before?: string | null): Promise<AuditPage>;
  listAnnouncements(): Promise<AnnouncementRecord[]>;
  saveAnnouncement(input: AnnouncementInput & { id?: string }): Promise<AnnouncementRecord>;
  deleteAnnouncement(id: string): Promise<void>;
  listFeedback(): Promise<FeedbackEntry[]>;
  setProfileVerified(userId: string, verified: boolean): Promise<void>;
  listMembers(search: string, offset: number): Promise<AdminMember[]>;
  awardCourse(userId: string, input: CourseInput): Promise<void>;
  awardBadge(userId: string, input: BadgeInput): Promise<void>;
  removeCourse(id: string): Promise<void>;
  removeBadge(id: string): Promise<void>;

  // Admin Panel (each call is checked again in the database)
  getAdminStats(): Promise<AdminStats>;
  getWebsiteStatus(): Promise<WebsiteStatus>;
  /** Super Admin only. */
  setWebsiteOnline(online: boolean): Promise<WebsiteStatus>;
  /** Super Admin only. 'none' removes the admin role. */
  setAdminRole(userId: string, role: AdminRole | 'none'): Promise<void>;
  /** Suspend (with a reason) or reactivate a member. Nothing is deleted. */
  setMemberSuspended(userId: string, suspended: boolean, reason?: string): Promise<void>;
  listAdminPosts(filter: AdminPostFilter, search: string, before?: string | null): Promise<AdminPostPage>;
}
