/**
 * SERVER ONLY. Never import this file from a 'use client' module.
 *
 * A Supabase client with the service role, for the few jobs members must not
 * be able to do themselves: deleting an auth account and running cleanup.
 * The key is read from SUPABASE_SERVICE_ROLE_KEY (never NEXT_PUBLIC_), so it
 * is never bundled into browser code. Returns null when it is not configured,
 * and the calling route answers 501 "not set up" instead of pretending.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { cleanKey, cleanSupabaseUrl } from '@/utils/supabase/env';

export function serviceRoleClient(env: NodeJS.ProcessEnv = process.env): SupabaseClient | null {
  if (typeof window !== 'undefined') throw new Error('serviceRoleClient() must only run on the server.');
  const url = cleanSupabaseUrl(env.NEXT_PUBLIC_SUPABASE_URL);
  const key = cleanKey(env.SUPABASE_SERVICE_ROLE_KEY);
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
