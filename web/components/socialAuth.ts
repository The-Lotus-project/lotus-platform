import type { Provider } from '@supabase/supabase-js';
import { createClient } from '@/utils/supabase/client';

/**
 * Social sign-in through Supabase Auth.
 * A provider works only when it is switched on in Supabase (Authentication > Providers)
 * AND listed in NEXT_PUBLIC_AUTH_PROVIDERS (comma separated, e.g. "google,facebook").
 * Instagram is not a Supabase Auth provider, so it is never enabled.
 */
export type SocialProvider = 'google' | 'facebook' | 'instagram';

export const SOCIAL_LABEL: Record<SocialProvider, string> = { google: 'Google', facebook: 'Facebook', instagram: 'Instagram' };

const SUPPORTED: SocialProvider[] = ['google', 'facebook'];

export function socialEnabled(p: SocialProvider): boolean {
  const list = (process.env.NEXT_PUBLIC_AUTH_PROVIDERS ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return SUPPORTED.includes(p) && list.includes(p);
}

/** Starts the provider's sign-in page. Returns an error message to show, or null while the browser leaves the page. */
export async function startSocialSignIn(p: SocialProvider, next: string): Promise<string | null> {
  if (!socialEnabled(p)) return `${SOCIAL_LABEL[p]} sign-in is not available yet. Please use your email and password.`;
  const redirectTo = `${window.location.origin}/auth/confirm?next=${encodeURIComponent(next)}`;
  const { error } = await createClient().auth.signInWithOAuth({ provider: p as Provider, options: { redirectTo } });
  return error ? `Could not start ${SOCIAL_LABEL[p]} sign-in. Please try again.` : null;
}
