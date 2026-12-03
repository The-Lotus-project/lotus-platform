'use client';

import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/utils/supabase/client';

/**
 * The one browser Supabase client for the Feed and Profile modules.
 * Uses your existing utils/supabase/client.ts (NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
 * so the session cookie is shared with Login, Signup and middleware.
 */
let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!client) client = createClient();
  return client;
}
