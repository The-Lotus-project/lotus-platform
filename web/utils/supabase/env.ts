/**
 * Cleans the Supabase settings as they are typed into a host's environment
 * variables, so a small copy-paste slip doesn't break login:
 * surrounding spaces or quotes, a trailing slash, or the API path
 * (`/rest/v1`, `/auth/v1`) copied along with the project URL.
 * A trailing slash otherwise makes every auth call fail with
 * "Invalid path specified in request URL".
 */
export function cleanSupabaseUrl(raw: string | undefined): string | undefined {
  if (!raw) return raw;
  return raw
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/\/(rest|auth)\/v1\/?$/, '')
    .replace(/\/+$/, '');
}

export function cleanKey(raw: string | undefined): string | undefined {
  return raw?.trim().replace(/^["']|["']$/g, '');
}

export const supabaseUrl = cleanSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
export const supabaseKey = cleanKey(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
