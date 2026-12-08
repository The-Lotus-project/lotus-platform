import type { LotusErrorKind } from '@/lib/lotus/errors';

const STATUS: Record<LotusErrorKind, number> = {
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  validation: 400,
  conflict: 409,
  rate_limited: 429,
  not_configured: 501,
  network: 502,
  server: 500,
};

/** The one JSON error shape every LOTUS route returns: { error: { kind, message } }. */
export function errorResponse(kind: LotusErrorKind, message: string): Response {
  return Response.json({ error: { kind, message } }, { status: STATUS[kind], headers: { 'cache-control': 'no-store' } });
}

export function okResponse(body: Record<string, unknown> = {}): Response {
  return Response.json({ ok: true, ...body }, { headers: { 'cache-control': 'no-store' } });
}

/** Browsers send Origin on POST; refuse requests that come from another site. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true; // same-origin navigations and server-to-server calls
  try {
    const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Constant-time comparison for shared secrets. */
export function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
