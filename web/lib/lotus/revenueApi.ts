'use client';

/**
 * Revenue & Monetization (master spec stage 3, Parts 16 and 17; database file 11,
 * 20261212000000_revenue.sql).
 *
 * LOTUS takes no payments: no payment provider is connected. Money is only
 * recorded here by finance administrators, and stays "unverified" until a finance
 * manager checks it against a bank or provider statement. Every rule (who may
 * see or change what, no edits or deletes of records, allocation approval) is
 * enforced by the database; this module only shapes the data. Until file 11 is
 * applied, reads return `null` / empty lists so the site keeps working.
 */
import { getSupabase } from '@/lib/supabase/client';
import { LotusError, toLotusError } from './errors';

type PgErr = { message: string; code?: string } | null;

const missing = (e: PgErr) =>
  !!e && (['PGRST202', 'PGRST204', 'PGRST205', '42P01', '42883', '42703'].includes(e.code ?? '') || /does not exist|schema cache/i.test(e.message));

export const NEEDS_REVENUE_UPDATE = 'This needs the LOTUS database update for revenue (file 11). Ask a LOTUS administrator.';

function fail(e: PgErr): never {
  throw missing(e) ? new LotusError('not_configured', NEEDS_REVENUE_UPDATE) : toLotusError(e, 'Revenue');
}

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await getSupabase().rpc(fn, args);
  if (error) fail(error);
  return data as T;
}

/* ------------------------------------------------------------------ */
/* Categories (the database allows exactly these)                      */
/* ------------------------------------------------------------------ */

export const REVENUE_SOURCES = {
  advertising: 'Advertising',
  sponsored_content: 'Sponsored content',
  brand_partnership: 'Brand partnerships',
  membership: 'Membership & subscriptions',
  courses: 'Courses',
  marketplace: 'Marketplace',
  events: 'Events & ticketing',
  creator_programme: 'Creator monetization',
  donation_grant: 'Donations & grants',
  other: 'Other revenue',
} as const;

export const EXPENSE_CATEGORIES = {
  operations: 'Company operations',
  infrastructure: 'Infrastructure (hosting, database, domain)',
  development: 'Development fund',
  marketing: 'Marketing',
  founder_compensation: 'Founder compensation',
  reserve_transfer: 'Transfer to reserve fund',
  professional_fees: 'Professional fees (CA, legal)',
  other: 'Other expense',
} as const;

export const ENTRY_KINDS = {
  revenue: 'Revenue',
  refund: 'Refund',
  tax: 'Tax (e.g. GST)',
  gateway_fee: 'Payment gateway fee',
  expense: 'Expense',
} as const;

export type EntryKind = keyof typeof ENTRY_KINDS;
export type FinanceRole = 'none' | 'viewer' | 'manager';

export const categoryLabel = (kind: EntryKind, c: string) =>
  (kind === 'revenue' ? (REVENUE_SOURCES as Record<string, string>)[c] : kind === 'expense' ? (EXPENSE_CATEGORIES as Record<string, string>)[c] : undefined) ?? c;

/* ------------------------------------------------------------------ */
/* Access                                                              */
/* ------------------------------------------------------------------ */

export interface FinanceAccess {
  /** false until database file 11 is applied. */
  ready: boolean;
  canView: boolean;
  canManage: boolean;
}

export async function getFinanceAccess(): Promise<FinanceAccess> {
  const sb = getSupabase();
  const [view, manage] = await Promise.all([sb.rpc('is_finance_admin', { p_manage: false }), sb.rpc('is_finance_admin', { p_manage: true })]);
  if (missing(view.error)) return { ready: false, canView: false, canManage: false };
  if (view.error) throw toLotusError(view.error, 'Revenue');
  return { ready: true, canView: Boolean(view.data), canManage: Boolean(manage.data) };
}

export interface FinanceTeamMember {
  userId: string;
  role: 'admin' | 'super_admin';
  financeRole: FinanceRole;
  username: string | null;
  fullName: string | null;
}

export const listFinanceTeam = () => rpc<FinanceTeamMember[]>('finance_team');
export const setFinanceRole = (userId: string, role: FinanceRole) => rpc<void>('set_finance_role', { p_user: userId, p_role: role });

/* ------------------------------------------------------------------ */
/* Summary                                                             */
/* ------------------------------------------------------------------ */

export interface RevenueSummary {
  from: string;
  to: string;
  grossRevenue: number;
  refunds: number;
  taxes: number;
  gatewayFees: number;
  netRevenue: number;
  expenses: number;
  resultAfterExpenses: number;
  unverified: { revenue: number; deductions: number; expenses: number; entries: number };
  revenueBySource: Record<string, number>;
  expensesByCategory: Record<string, number>;
  monthly: { month: string; revenue: number; deductions: number; expenses: number }[];
  allocation?: {
    ruleId: string;
    effectiveFrom: string;
    basis: number;
    operations: number;
    infrastructure: number;
    development: number;
    marketing: number;
    founder: number;
    reserve: number;
  };
}

const num = (v: unknown) => Number(v ?? 0) || 0;
const numMap = (o: Record<string, unknown> | null | undefined) => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k, num(v)]));

export async function getRevenueSummary(from: string, to: string): Promise<RevenueSummary> {
  const r = await rpc<Record<string, unknown>>('revenue_summary', { p_from: from, p_to: to });
  const u = (r.unverified ?? {}) as Record<string, unknown>;
  const a = r.allocation as Record<string, unknown> | undefined;
  return {
    from: String(r.from),
    to: String(r.to),
    grossRevenue: num(r.grossRevenue),
    refunds: num(r.refunds),
    taxes: num(r.taxes),
    gatewayFees: num(r.gatewayFees),
    netRevenue: num(r.netRevenue),
    expenses: num(r.expenses),
    resultAfterExpenses: num(r.resultAfterExpenses),
    unverified: { revenue: num(u.revenue), deductions: num(u.deductions), expenses: num(u.expenses), entries: num(u.entries) },
    revenueBySource: numMap(r.revenueBySource as Record<string, unknown>),
    expensesByCategory: numMap(r.expensesByCategory as Record<string, unknown>),
    monthly: ((r.monthly as Record<string, unknown>[]) ?? []).map((m) => ({ month: String(m.month), revenue: num(m.revenue), deductions: num(m.deductions), expenses: num(m.expenses) })),
    allocation: a
      ? {
          ruleId: String(a.ruleId),
          effectiveFrom: String(a.effectiveFrom),
          basis: num(a.basis),
          operations: num(a.operations),
          infrastructure: num(a.infrastructure),
          development: num(a.development),
          marketing: num(a.marketing),
          founder: num(a.founder),
          reserve: num(a.reserve),
        }
      : undefined,
  };
}

/* ------------------------------------------------------------------ */
/* Financial records                                                   */
/* ------------------------------------------------------------------ */

export interface FinanceEntry {
  id: string;
  kind: EntryKind;
  category: string;
  amount: number;
  date: string;
  description: string;
  reference: string;
  counterparty: string;
  campaignId: string | null;
  status: 'recorded' | 'verified' | 'void';
  verifiedAt: string | null;
  voidReason: string | null;
  createdAt: string;
}

type EntryRow = {
  id: string;
  kind: EntryKind;
  category: string;
  amount_inr: number | string;
  entry_date: string;
  description: string;
  reference: string;
  counterparty: string;
  campaign_id: string | null;
  status: FinanceEntry['status'];
  verified_at: string | null;
  void_reason: string | null;
  created_at: string;
};

const toEntry = (r: EntryRow): FinanceEntry => ({
  id: r.id,
  kind: r.kind,
  category: r.category,
  amount: num(r.amount_inr),
  date: r.entry_date,
  description: r.description,
  reference: r.reference ?? '',
  counterparty: r.counterparty ?? '',
  campaignId: r.campaign_id,
  status: r.status,
  verifiedAt: r.verified_at,
  voidReason: r.void_reason,
  createdAt: r.created_at,
});

export async function listFinanceEntries(opts: { from: string; to: string; kind?: EntryKind | 'all' }): Promise<FinanceEntry[]> {
  let q = getSupabase().from('finance_entries').select('*').gte('entry_date', opts.from).lte('entry_date', opts.to);
  if (opts.kind && opts.kind !== 'all') q = q.eq('kind', opts.kind);
  const { data, error } = await q.order('entry_date', { ascending: false }).order('created_at', { ascending: false }).limit(1000);
  if (error) fail(error);
  return ((data ?? []) as EntryRow[]).map(toEntry);
}

export interface EntryInput {
  kind: EntryKind;
  category: string;
  amount: number;
  date: string;
  description: string;
  reference?: string;
  counterparty?: string;
  campaignId?: string | null;
}

export async function recordFinanceEntry(e: EntryInput): Promise<FinanceEntry> {
  if (!(e.amount > 0)) throw new LotusError('validation', 'Enter an amount above zero.');
  if (Math.round(e.amount * 100) !== e.amount * 100) throw new LotusError('validation', 'Use at most two decimals (paise).');
  if (e.description.trim().length < 2) throw new LotusError('validation', 'Describe the entry.');
  const { data, error } = await getSupabase()
    .from('finance_entries')
    .insert({
      kind: e.kind,
      category: e.category.trim(),
      amount_inr: e.amount,
      entry_date: e.date,
      description: e.description.trim(),
      reference: (e.reference ?? '').trim(),
      counterparty: (e.counterparty ?? '').trim(),
      campaign_id: e.campaignId || null,
    })
    .select('*')
    .single();
  if (error) fail(error);
  return toEntry(data as EntryRow);
}

export const verifyFinanceEntry = (id: string) => rpc<void>('verify_finance_entry', { p_entry: id });
export const voidFinanceEntry = (id: string, reason: string) => rpc<void>('void_finance_entry', { p_entry: id, p_reason: reason });

/* ------------------------------------------------------------------ */
/* Allocation rules                                                    */
/* ------------------------------------------------------------------ */

export const ALLOCATION_PARTS = {
  operations: 'Company operations',
  infrastructure: 'Infrastructure',
  development: 'Development fund',
  marketing: 'Marketing',
  founder: 'Founder compensation',
  reserve: 'Reserve fund',
} as const;
export type AllocationPart = keyof typeof ALLOCATION_PARTS;

export interface AllocationRule {
  id: string;
  effectiveFrom: string;
  pct: Record<AllocationPart, number>;
  notes: string;
  status: 'proposed' | 'approved' | 'rejected' | 'superseded';
  decidedAt: string | null;
  createdAt: string;
}

const PARTS = Object.keys(ALLOCATION_PARTS) as AllocationPart[];

export async function listAllocationRules(): Promise<AllocationRule[]> {
  const { data, error } = await getSupabase().from('finance_allocation_rules').select('*').order('created_at', { ascending: false }).limit(100);
  if (error) fail(error);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    effectiveFrom: String(r.effective_from),
    pct: Object.fromEntries(PARTS.map((p) => [p, num(r[`${p}_pct`])])) as Record<AllocationPart, number>,
    notes: String(r.notes ?? ''),
    status: r.status as AllocationRule['status'],
    decidedAt: (r.decided_at as string) ?? null,
    createdAt: String(r.created_at),
  }));
}

export async function proposeAllocationRule(effectiveFrom: string, pct: Record<AllocationPart, number>, notes: string): Promise<void> {
  const total = PARTS.reduce((a, p) => a + (pct[p] || 0), 0);
  if (Math.abs(total - 100) > 0.001) throw new LotusError('validation', `The parts must add up to 100% (now ${total}%).`);
  const { error } = await getSupabase()
    .from('finance_allocation_rules')
    .insert({ effective_from: effectiveFrom, notes: notes.trim(), ...Object.fromEntries(PARTS.map((p) => [`${p}_pct`, pct[p] || 0])) });
  if (error) fail(error);
}

export const decideAllocationRule = (id: string, approve: boolean) => rpc<void>('decide_allocation_rule', { p_rule: id, p_approve: approve });

/* ------------------------------------------------------------------ */
/* Advertisers and campaigns                                           */
/* ------------------------------------------------------------------ */

export interface Advertiser {
  id: string;
  name: string;
  kind: 'business' | 'brand' | 'community' | 'individual' | 'nonprofit';
  contactName: string;
  email: string;
  phone: string;
  website: string;
  gstNumber: string;
  notes: string;
  status: 'active' | 'inactive';
}

export const ADVERTISER_KINDS: Record<Advertiser['kind'], string> = {
  business: 'Business',
  brand: 'Brand',
  community: 'Community',
  individual: 'Individual',
  nonprofit: 'Non-profit / temple',
};

export async function listAdvertisers(): Promise<Advertiser[]> {
  const { data, error } = await getSupabase().from('advertisers').select('*').order('name').limit(500);
  if (error) fail(error);
  return ((data ?? []) as Record<string, string>[]).map((r) => ({
    id: r.id,
    name: r.name,
    kind: r.kind as Advertiser['kind'],
    contactName: r.contact_name ?? '',
    email: r.email ?? '',
    phone: r.phone ?? '',
    website: r.website ?? '',
    gstNumber: r.gst_number ?? '',
    notes: r.notes ?? '',
    status: r.status as Advertiser['status'],
  }));
}

export async function saveAdvertiser(a: Omit<Advertiser, 'id'> & { id?: string }): Promise<void> {
  if (a.name.trim().length < 2) throw new LotusError('validation', 'Enter the advertiser’s name.');
  if (a.website.trim() && !/^https:\/\//i.test(a.website.trim())) throw new LotusError('validation', 'The website must start with https://');
  const row = {
    name: a.name.trim(),
    kind: a.kind,
    contact_name: a.contactName.trim(),
    email: a.email.trim(),
    phone: a.phone.trim(),
    website: a.website.trim(),
    gst_number: a.gstNumber.trim().toUpperCase(),
    notes: a.notes.trim(),
    status: a.status,
  };
  const sb = getSupabase();
  const { error } = a.id ? await sb.from('advertisers').update(row).eq('id', a.id) : await sb.from('advertisers').insert(row);
  if (error) fail(error);
}

export interface Campaign {
  id: string;
  advertiserId: string;
  name: string;
  kind: 'direct' | 'sponsored_post' | 'brand_partnership' | 'community_campaign' | 'business';
  placement: 'right_rail' | 'feed' | 'both';
  status: 'draft' | 'active' | 'paused' | 'ended';
  startsOn: string | null;
  endsOn: string | null;
  pricing: 'fixed' | 'cpm' | 'cpc' | 'free';
  rate: number;
  budget: number;
  paymentStatus: 'unpaid' | 'invoiced' | 'paid' | 'refunded' | 'waived';
  invoiceRef: string;
  notes: string;
}

export const CAMPAIGN_KINDS: Record<Campaign['kind'], string> = {
  direct: 'Direct advertisement',
  sponsored_post: 'Sponsored post',
  brand_partnership: 'Brand partnership',
  community_campaign: 'Community campaign',
  business: 'Business promotion',
};
export const PLACEMENTS: Record<Campaign['placement'], string> = { right_rail: 'Right sidebar', feed: 'Feed', both: 'Sidebar and feed' };
export const PRICING: Record<Campaign['pricing'], string> = { fixed: 'Fixed price', cpm: 'Per 1,000 views', cpc: 'Per click', free: 'Free / in kind' };
export const PAYMENT_STATUS: Record<Campaign['paymentStatus'], string> = {
  unpaid: 'Unpaid',
  invoiced: 'Invoiced',
  paid: 'Paid (record checked)',
  refunded: 'Refunded',
  waived: 'Waived',
};

export async function listCampaigns(): Promise<Campaign[]> {
  const { data, error } = await getSupabase().from('ad_campaigns').select('*').order('created_at', { ascending: false }).limit(500);
  if (error) fail(error);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    advertiserId: String(r.advertiser_id),
    name: String(r.name),
    kind: r.kind as Campaign['kind'],
    placement: r.placement as Campaign['placement'],
    status: r.status as Campaign['status'],
    startsOn: (r.starts_on as string) ?? null,
    endsOn: (r.ends_on as string) ?? null,
    pricing: r.pricing as Campaign['pricing'],
    rate: num(r.rate_inr),
    budget: num(r.budget_inr),
    paymentStatus: r.payment_status as Campaign['paymentStatus'],
    invoiceRef: String(r.invoice_ref ?? ''),
    notes: String(r.notes ?? ''),
  }));
}

export async function saveCampaign(c: Omit<Campaign, 'id'> & { id?: string }): Promise<void> {
  if (c.name.trim().length < 2) throw new LotusError('validation', 'Name the campaign.');
  if (!c.advertiserId) throw new LotusError('validation', 'Choose the advertiser.');
  if (c.startsOn && c.endsOn && c.endsOn < c.startsOn) throw new LotusError('validation', 'The end date must be on or after the start date.');
  const row = {
    advertiser_id: c.advertiserId,
    name: c.name.trim(),
    kind: c.kind,
    placement: c.placement,
    status: c.status,
    starts_on: c.startsOn || null,
    ends_on: c.endsOn || null,
    pricing: c.pricing,
    rate_inr: c.rate || 0,
    budget_inr: c.budget || 0,
    payment_status: c.paymentStatus,
    invoice_ref: c.invoiceRef.trim(),
    notes: c.notes.trim(),
  };
  const sb = getSupabase();
  const { error } = c.id ? await sb.from('ad_campaigns').update(row).eq('id', c.id) : await sb.from('ad_campaigns').insert(row);
  if (error) fail(error);
}

/* ------------------------------------------------------------------ */
/* Advertisement performance and feed ads                              */
/* ------------------------------------------------------------------ */

export interface AdPerformance {
  adId: string;
  title: string;
  placement: 'right_rail' | 'feed';
  active: boolean;
  campaignName: string | null;
  advertiserName: string | null;
  impressions: number;
  clicks: number;
}

/** `null` until database file 11 is applied. */
export async function getAdPerformance(days = 30): Promise<AdPerformance[] | null> {
  const { data, error } = await getSupabase().rpc('ad_performance', { p_days: days });
  if (missing(error)) return null;
  if (error) throw toLotusError(error, 'Revenue');
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    adId: String(r.adId),
    title: String(r.title),
    placement: r.placement === 'feed' ? 'feed' : 'right_rail',
    active: Boolean(r.active),
    campaignName: (r.campaignName as string) ?? null,
    advertiserName: (r.advertiserName as string) ?? null,
    impressions: num(r.impressions),
    clicks: num(r.clicks),
  }));
}

export async function getFeedAdEvery(): Promise<number | null> {
  const { data, error } = await getSupabase().rpc('feed_ad_every');
  if (error) return null;
  return num(data);
}

export const setFeedAdEvery = (every: number) => rpc<void>('set_feed_ad_every', { p_every: every });

export interface FeedAd {
  id: string;
  title: string;
  body: string;
  imageUrl: string;
  linkUrl: string;
}

const safe = (u: unknown) => {
  const s = typeof u === 'string' ? u.trim() : '';
  return /^https:\/\//i.test(s) || (/^\/(?!\/)/.test(s) && !s.includes('\\')) ? s : '';
};

/**
 * Live feed advertisements and how often to show one (every N posts).
 * Before database file 11, or with the setting at 0: no feed ads.
 */
export async function getFeedAds(): Promise<{ every: number; ads: FeedAd[] }> {
  const sb = getSupabase();
  const every = await getFeedAdEvery();
  if (!every) return { every: 0, ads: [] };
  const { data, error } = await sb
    .from('announcements')
    .select('id, title, body, image_url, link_url, starts_at, ends_at')
    .eq('kind', 'advertisement')
    .eq('placement', 'feed')
    .eq('active', true)
    .order('pinned', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(10);
  if (error) return { every: 0, ads: [] };
  const now = Date.now();
  const ads = ((data ?? []) as Record<string, string | null>[])
    .filter((r) => (!r.starts_at || Date.parse(r.starts_at) <= now) && (!r.ends_at || Date.parse(r.ends_at) > now))
    .map((r) => ({ id: String(r.id), title: r.title ?? '', body: r.body ?? '', imageUrl: safe(r.image_url), linkUrl: safe(r.link_url) }));
  return { every: Math.max(6, every), ads };
}

/** Counts a view or click once per member per day. Never blocks or fails the page. */
export function recordAdEvent(adId: string, kind: 'impression' | 'click'): void {
  const key = `lotus-ad:${kind}:${adId}:${new Date().toISOString().slice(0, 10)}`;
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
  } catch {
    /* private mode: the database still counts each member once a day */
  }
  void getSupabase()
    .rpc('record_ad_event', { p_ad: adId, p_kind: kind })
    .then(
      () => undefined,
      () => undefined,
    );
}

/* ------------------------------------------------------------------ */
/* CSV export                                                          */
/* ------------------------------------------------------------------ */

export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    let s = v == null ? '' : String(v);
    // Spreadsheet formula injection: a leading = + - @ is made literal.
    if (/^[=+\-@\t\r]/.test(s) && typeof v === 'string') s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(',')).join('\r\n');
}

export function downloadCsv(name: string, rows: (string | number | null | undefined)[][]): void {
  const blob = new Blob(['﻿' + toCsv(rows)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
