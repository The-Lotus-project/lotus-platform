'use client';

import { getSupabase } from '@/lib/supabase/client';
import type { LotusApi } from './api';
import { createSupabaseApi } from './supabaseApi';

let api: LotusApi | null = null;

/** The data source for the Feed and Profile modules (Supabase). */
export function getApi(): LotusApi {
  if (!api) api = createSupabaseApi(getSupabase());
  return api;
}

export * from './types';
export { timeAgo, compactNumber } from './format';
export { LIMITS, POST_VISIBILITIES, REPORT_REASONS, REPORT_TARGETS } from './validation';
export { LotusError, isLotusError, type LotusErrorKind } from './errors';
