'use client';

/**
 * Admin Panel sections added in stage 1 of the master spec (migration file 9,
 * 20261210000000_admin_sections.sql). Every function calls a database function
 * that checks the caller again, so hiding a page is never the protection.
 */
import { getSupabase } from '@/lib/supabase/client';
import { toLotusError } from './errors';

type Res<T> = { data: T; error: { message: string; code?: string } | null };
function unwrapRpc<T>(res: Res<T>, feature: string): T {
  if (res.error) throw toLotusError(res.error, feature);
  return res.data;
}
const rpc = async <T>(fn: string, args: Record<string, unknown> | undefined, feature: string): Promise<T> =>
  unwrapRpc((await getSupabase().rpc(fn, args)) as Res<T>, feature);

export interface AdminOverview {
  totalMembers: number;
  activeMembers: number;
  activeToday: number;
  newMembers7d: number;
  newMembers30d: number;
  suspendedMembers: number;
  totalPosts: number;
  hiddenPosts: number;
  totalReels: number;
  totalCommunities: number;
  superCommunities: number;
  pendingApprovals: number;
  openReports: number;
  newFeedback: number;
  websiteOnline: boolean;
  databaseBytes: number;
  storageBytes: number;
  generatedAt: string;
}

export interface GrowthDay {
  day: string;
  newMembers: number;
  posts: number;
  reels: number;
  comments: number;
  reactions: number;
  communities: number;
}

export interface DatabaseStatus {
  databaseBytes: number;
  postgresVersion: string;
  tables: { name: string; rows: number; bytes: number }[];
  buckets: { id: string; public: boolean; files: number; bytes: number }[];
  authUsers: number;
  checkedAt: string;
}

export interface BackupRecord {
  id: number;
  backupName: string;
  backupAt: string;
  result: 'complete' | 'partial' | 'failed';
  notes: string;
  createdAt: string;
}

export interface AdminSession {
  id: string;
  createdAt: string;
  lastActiveAt: string;
  userAgent: string;
  ip: string;
}

export type AdminPrefs = {
  emailNotifications?: boolean;
  securityAlerts?: boolean;
  adminNotifications?: boolean;
  dashboardStart?: string;
  compactTables?: boolean;
};

export interface MyAdminAccount {
  userId: string;
  role: 'admin' | 'super_admin';
  designation: string;
  phone: string;
  address: string;
  prefs: AdminPrefs;
  adminSince: string;
  email: string;
  lastSignInAt: string | null;
  mfaEnabled: boolean;
  sessions: AdminSession[];
}

export interface SecurityOverview {
  admins: {
    userId: string;
    role: 'admin' | 'super_admin';
    designation: string;
    fullName: string;
    username: string;
    avatarUrl: string | null;
    adminSince: string;
    lastSignInAt: string | null;
    mfaEnabled: boolean;
    openSessions: number;
  }[];
  membersWithMfa: number;
  suspendedMembers: number;
  securityEvents: { id: number; action: string; at: string; actorId: string | null; actorName: string; targetType: string; targetId: string | null; details: Record<string, unknown> }[];
  checkedAt: string;
}

export interface SupportRequest {
  id: string;
  userId: string | null;
  fullName: string;
  username: string;
  category: string;
  rating: number | null;
  message: string;
  page: string;
  status: 'new' | 'in_progress' | 'resolved';
  createdAt: string;
}

export interface MaintenanceNotice {
  message: string;
  expectedBack: string;
}

const num = (v: unknown) => Number(v ?? 0);

export const adminSections = {
  async overview(): Promise<AdminOverview> {
    const d = await rpc<Record<string, unknown>>('admin_overview', undefined, 'Admin Dashboard');
    return {
      totalMembers: num(d.totalMembers),
      activeMembers: num(d.activeMembers),
      activeToday: num(d.activeToday),
      newMembers7d: num(d.newMembers7d),
      newMembers30d: num(d.newMembers30d),
      suspendedMembers: num(d.suspendedMembers),
      totalPosts: num(d.totalPosts),
      hiddenPosts: num(d.hiddenPosts),
      totalReels: num(d.totalReels),
      totalCommunities: num(d.totalCommunities),
      superCommunities: num(d.superCommunities),
      pendingApprovals: num(d.pendingApprovals),
      openReports: num(d.openReports),
      newFeedback: num(d.newFeedback),
      websiteOnline: d.websiteOnline !== false,
      databaseBytes: num(d.databaseBytes),
      storageBytes: num(d.storageBytes),
      generatedAt: String(d.generatedAt ?? new Date().toISOString()),
    };
  },

  async growth(days: number): Promise<GrowthDay[]> {
    const rows = await rpc<Record<string, unknown>[]>('admin_growth', { p_days: days }, 'Reports');
    return (rows ?? []).map((r) => ({
      day: String(r.day),
      newMembers: num(r.new_members),
      posts: num(r.posts),
      reels: num(r.reels),
      comments: num(r.comments),
      reactions: num(r.reactions),
      communities: num(r.communities),
    }));
  },

  async databaseStatus(): Promise<DatabaseStatus> {
    const d = await rpc<DatabaseStatus>('admin_database_status', undefined, 'Database status');
    return {
      ...d,
      databaseBytes: num(d.databaseBytes),
      tables: (d.tables ?? []).map((t) => ({ ...t, rows: num(t.rows), bytes: num(t.bytes) })),
      buckets: (d.buckets ?? []).map((b) => ({ ...b, files: num(b.files), bytes: num(b.bytes) })),
    };
  },

  async listBackups(): Promise<BackupRecord[]> {
    const res = await getSupabase()
      .from('admin_backup_log')
      .select('id, backup_name, backup_at, result, notes, created_at')
      .order('backup_at', { ascending: false })
      .limit(50);
    const rows = unwrapRpc(res as Res<Record<string, unknown>[]>, 'Backup history') ?? [];
    return rows.map((r) => ({
      id: num(r.id),
      backupName: String(r.backup_name),
      backupAt: String(r.backup_at),
      result: r.result as BackupRecord['result'],
      notes: String(r.notes ?? ''),
      createdAt: String(r.created_at),
    }));
  },

  async recordBackup(name: string, backupAt: string, result: BackupRecord['result'], notes: string): Promise<void> {
    await rpc('admin_record_backup', { p_name: name, p_backup_at: backupAt, p_result: result, p_notes: notes }, 'Backup history');
  },

  async securityOverview(): Promise<SecurityOverview> {
    return rpc<SecurityOverview>('admin_security_overview', undefined, 'Security & Access');
  },

  async myAccount(): Promise<MyAdminAccount> {
    const a = await rpc<MyAdminAccount>('my_admin_account', undefined, 'Admin Profile');
    return { ...a, prefs: a.prefs ?? {}, sessions: a.sessions ?? [] };
  },

  async updateMyProfile(p: { designation: string; phone: string; address: string; prefs: AdminPrefs }): Promise<void> {
    await rpc('update_my_admin_profile', { p_designation: p.designation, p_phone: p.phone, p_address: p.address, p_prefs: p.prefs }, 'Admin Profile');
  },

  async listSupport(status: SupportRequest['status'] | 'all'): Promise<SupportRequest[]> {
    let q = getSupabase()
      .from('feedback')
      .select('id, user_id, category, rating, message, page, status, created_at, profiles:user_id (full_name, username)')
      .order('created_at', { ascending: false })
      .limit(100);
    if (status !== 'all') q = q.eq('status', status);
    const rows = unwrapRpc((await q) as Res<Record<string, unknown>[]>, 'Support requests') ?? [];
    return rows.map((r) => {
      const p = (Array.isArray(r.profiles) ? r.profiles[0] : r.profiles) as { full_name?: string; username?: string } | null;
      return {
        id: String(r.id),
        userId: (r.user_id as string | null) ?? null,
        fullName: p?.full_name ?? '',
        username: p?.username ?? '',
        category: String(r.category),
        rating: r.rating == null ? null : num(r.rating),
        message: String(r.message),
        page: String(r.page ?? ''),
        status: (r.status as SupportRequest['status']) ?? 'new',
        createdAt: String(r.created_at),
      };
    });
  },

  async setSupportStatus(id: string, status: SupportRequest['status']): Promise<void> {
    await rpc('admin_set_feedback_status', { p_id: id, p_status: status }, 'Support requests');
  },

  async broadcast(text: string, link: string): Promise<number> {
    return num(await rpc('admin_broadcast', { p_text: text, p_link: link || null }, 'Member notices'));
  },

  async maintenanceNotice(): Promise<MaintenanceNotice> {
    return rpc<MaintenanceNotice>('lotus_maintenance_notice', undefined, 'Maintenance message');
  },

  async setMaintenanceNotice(message: string, expectedBack: string | null): Promise<MaintenanceNotice> {
    return rpc<MaintenanceNotice>('admin_set_maintenance_notice', { p_message: message, p_expected_back: expectedBack }, 'Maintenance message');
  },
};

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(n) / Math.log(1024)), u.length - 1);
  return `${(n / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${u[i]}`;
}

/** Supabase Free plan limits as published on supabase.com/pricing (500 MB database, 1 GB files, 50,000 MAU). Update here if the plan changes. */
export const FREE_PLAN = { databaseBytes: 500 * 1024 ** 2, storageBytes: 1024 ** 3, monthlyActiveUsers: 50_000 };
