'use client';

/**
 * Marketplace shops, shop / ad booking requests and shop-owner categories
 * (13 Dec 2026 update, database file 13, 20261214000000_privacy_creators_marketplace.sql).
 *
 * Anyone can browse and buy. Selling needs a shop that a LOTUS admin approved:
 * members ask in Settings > Marketplace settings, admins answer in Admin > Advertisement & Promotion.
 * The database enforces every rule; this module only shapes the data.
 * Before file 13 is applied, everyone can still sell as before.
 */
import { getSupabase } from '@/lib/supabase/client';
import { LotusError, toLotusError } from './errors';
import type { ProfileSummary } from './types';

type PgErr = { message: string; code?: string } | null;
const missing = (e: PgErr) =>
  !!e && (['PGRST202', 'PGRST204', 'PGRST205', '42P01', '42883', '42703'].includes(e.code ?? '') || /does not exist|schema cache/i.test(e.message));
const NEEDS_UPDATE = 'This needs the LOTUS database update of 13 December (file 13). Ask a LOTUS administrator.';

function unwrap<T>(res: { data: T; error: PgErr }, feature = 'Marketplace'): T {
  if (res.error) throw missing(res.error) ? new LotusError('not_configured', NEEDS_UPDATE) : toLotusError(res.error, feature);
  return res.data;
}

async function uid(): Promise<string> {
  const { data } = await getSupabase().auth.getUser();
  if (!data.user) throw new LotusError('unauthenticated', 'Please sign in again.');
  return data.user.id;
}

async function people(ids: string[]): Promise<Map<string, ProfileSummary>> {
  const unique = [...new Set(ids)].filter(Boolean);
  if (!unique.length) return new Map();
  const rows = unwrap(await getSupabase().from('profiles').select('id, username, full_name, avatar_url, is_verified').in('id', unique)) as {
    id: string;
    username: string | null;
    full_name: string | null;
    avatar_url: string | null;
    is_verified: boolean | null;
  }[];
  return new Map(
    rows.map((r) => [r.id, { id: r.id, username: r.username ?? r.id, fullName: r.full_name || r.username || 'LOTUS member', avatarUrl: r.avatar_url, isVerified: Boolean(r.is_verified) }]),
  );
}

/* ---------- Your shop ---------- */

export interface MyShop {
  /** May list items for sale now. */
  canSell: boolean;
  /** Has a shop row (approved once), even if a LOTUS admin closed it. */
  hasShop: boolean;
  active: boolean;
  shopName: string;
  /** false before database file 13: then every member can sell, as before. */
  upgraded: boolean;
}

export async function getMyShop(): Promise<MyShop> {
  const sb = getSupabase();
  const me = await uid();
  const [seller, row] = await Promise.all([
    sb.rpc('is_market_seller', { p_user: me }),
    sb.from('market_sellers').select('shop_name, active').eq('user_id', me).maybeSingle(),
  ]);
  if (seller.error && missing(seller.error)) return { canSell: true, hasShop: false, active: false, shopName: '', upgraded: false };
  const canSell = Boolean(unwrap(seller));
  const r = (row.error ? null : row.data) as { shop_name: string; active: boolean } | null;
  return { canSell, hasShop: Boolean(r), active: Boolean(r?.active), shopName: r?.shop_name ?? '', upgraded: true };
}

/** Removes a category you added (listings in it stay, without a category). */
export async function deleteMarketCategory(id: string): Promise<void> {
  const rows = unwrap(await getSupabase().from('market_categories').delete().eq('id', id).select('id'));
  if (!rows?.length) throw new LotusError('forbidden', 'You can only remove categories that you added.');
}

/* ---------- Shop and ad booking requests ---------- */

export type BookingKind = 'shop' | 'ad';
export type BookingStatus = 'pending' | 'approved' | 'declined';

export interface BookingRequest {
  id: string;
  user: ProfileSummary;
  kind: BookingKind;
  title: string;
  message: string;
  contact: string;
  status: BookingStatus;
  adminNote: string | null;
  createdAt: string;
  decidedAt: string | null;
}

type BookingRow = {
  id: string;
  user_id: string;
  kind: BookingKind;
  title: string;
  message: string;
  contact: string;
  status: BookingStatus;
  admin_note: string | null;
  created_at: string;
  decided_at: string | null;
};

async function toBookings(rows: BookingRow[]): Promise<BookingRequest[]> {
  const map = await people(rows.map((r) => r.user_id));
  return rows.map((r) => ({
    id: r.id,
    user: map.get(r.user_id) ?? { id: r.user_id, username: r.user_id, fullName: 'LOTUS member', avatarUrl: null, isVerified: false },
    kind: r.kind,
    title: r.title,
    message: r.message,
    contact: r.contact,
    status: r.status,
    adminNote: r.admin_note,
    createdAt: r.created_at,
    decidedAt: r.decided_at,
  }));
}

/** Your own requests (or, for LOTUS admins with all = true, everyone's: the database decides). */
export async function listBookingRequests(opts: { mine?: boolean; status?: BookingStatus } = {}): Promise<BookingRequest[]> {
  let q = getSupabase().from('booking_requests').select('*').order('created_at', { ascending: false }).limit(200);
  if (opts.mine) q = q.eq('user_id', await uid());
  if (opts.status) q = q.eq('status', opts.status);
  return toBookings(unwrap(await q) as BookingRow[]);
}

export async function sendBookingRequest(r: { kind: BookingKind; title: string; message: string; contact: string }): Promise<void> {
  const title = r.title.trim();
  if (title.length < 2) throw new LotusError('validation', r.kind === 'shop' ? 'Please give your shop a name.' : 'Please say what you would like to advertise.');
  unwrap(await getSupabase().from('booking_requests').insert({ user_id: await uid(), kind: r.kind, title, message: r.message.trim(), contact: r.contact.trim() }));
}

export async function withdrawBookingRequest(id: string): Promise<void> {
  unwrap(await getSupabase().from('booking_requests').delete().eq('id', id));
}

/** LOTUS admins: approve (opens the shop for a shop request) or decline. */
export async function decideBookingRequest(id: string, approve: boolean, note: string): Promise<void> {
  unwrap(await getSupabase().rpc('decide_booking_request', { p_request: id, p_approve: approve, p_note: note.trim() || null }));
}

/* ---------- Shops (LOTUS admins) ---------- */

export interface Shop {
  user: ProfileSummary;
  shopName: string;
  active: boolean;
  approvedAt: string;
}

export async function listShops(): Promise<Shop[]> {
  const rows = unwrap(await getSupabase().from('market_sellers').select('*').order('approved_at', { ascending: false }).limit(500)) as {
    user_id: string;
    shop_name: string;
    active: boolean;
    approved_at: string;
  }[];
  const map = await people(rows.map((r) => r.user_id));
  return rows.map((r) => ({
    user: map.get(r.user_id) ?? { id: r.user_id, username: r.user_id, fullName: 'LOTUS member', avatarUrl: null, isVerified: false },
    shopName: r.shop_name,
    active: r.active,
    approvedAt: r.approved_at,
  }));
}

export async function setShopActive(userId: string, active: boolean): Promise<void> {
  unwrap(await getSupabase().rpc('set_market_seller_active', { p_user: userId, p_active: active }));
}
