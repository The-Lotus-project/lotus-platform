/**
 * Where to send a member after login or email confirmation.
 * Only paths on this website are allowed (for example "/feed" or "/profile/123").
 * Anything that could point to another website ("//evil.com", "/\evil.com",
 * "https://evil.com", hidden control characters) falls back to the Feed.
 */
export const DEFAULT_NEXT = '/feed';

export function safeNext(value: string | null | undefined): string {
  if (!value || typeof value !== 'string') return DEFAULT_NEXT;
  // Must be a single leading slash, followed by something that is not another slash or a backslash.
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return DEFAULT_NEXT;
  // Browsers treat backslashes like slashes and drop tabs/newlines, so refuse them anywhere.
  if (/[\\\u0000-\u001f\u007f]/.test(value)) return DEFAULT_NEXT;
  // Final check: resolved against a placeholder origin, it must stay on that origin.
  try {
    const base = 'https://lotus.invalid';
    const resolved = new URL(value, base);
    if (resolved.origin !== base) return DEFAULT_NEXT;
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return DEFAULT_NEXT;
  }
}
