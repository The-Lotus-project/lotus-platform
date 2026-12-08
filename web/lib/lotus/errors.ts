/**
 * One error type for everything the data layer throws, so screens can tell
 * "nothing here yet" (an empty array or null) apart from a real failure, and
 * failures apart from each other.
 *
 * The `message` is always safe to show to a member: database messages are
 * passed through only when LOTUS wrote them (validation, permission and
 * rate-limit messages raised by the migrations); anything else becomes a
 * generic message, and the raw detail stays in `cause`.
 */
export type LotusErrorKind =
  | 'unauthenticated' // no session, or it expired
  | 'forbidden' // row level security or a permission check said no
  | 'not_found'
  | 'validation' // a check constraint or a LOTUS rule rejected the input
  | 'conflict' // duplicate (unique constraint)
  | 'rate_limited'
  | 'not_configured' // a migration, bucket or server setting is missing
  | 'network'
  | 'server';

export class LotusError extends Error {
  readonly kind: LotusErrorKind;
  readonly code?: string;
  readonly cause?: unknown;
  constructor(kind: LotusErrorKind, message: string, opts: { code?: string; cause?: unknown } = {}) {
    super(message);
    this.name = 'LotusError';
    this.kind = kind;
    this.code = opts.code;
    this.cause = opts.cause;
  }
}

export function isLotusError(e: unknown): e is LotusError {
  return e instanceof LotusError;
}

type PgLike = { message?: string; code?: string; details?: string | null; hint?: string | null; status?: number };

const GENERIC: Record<LotusErrorKind, string> = {
  unauthenticated: 'Please log in again.',
  forbidden: 'You do not have permission to do that.',
  not_found: 'That item is no longer available.',
  validation: 'Some details are missing or not allowed. Please check and try again.',
  conflict: 'That already exists.',
  rate_limited: 'You are doing that too often. Please wait a little and try again.',
  not_configured: 'This feature is not set up yet.',
  network: 'Could not reach LOTUS. Check your internet connection and try again.',
  server: 'Something went wrong on our side. Please try again.',
};

/** Messages the LOTUS migrations raise on purpose: short, human, no SQL in them. */
function isOwnMessage(msg: string): boolean {
  return (
    msg.length > 0 &&
    msg.length <= 240 &&
    /^[A-Z]/.test(msg) &&
    !/\b(relation|column|syntax|violates|constraint|function|schema|permission denied|policy|null value|operator|cast|duplicate key)\b/i.test(msg)
  );
}

/**
 * Turns a Supabase / PostgREST / Postgres error into a LotusError.
 * `feature` names the section for "not set up yet" messages (e.g. "Messenger").
 */
export function toLotusError(e: unknown, feature?: string): LotusError {
  if (e instanceof LotusError) return e;
  const err = (e ?? {}) as PgLike;
  const msg = (typeof err.message === 'string' ? err.message : e instanceof Error ? e.message : '') || '';
  const code = err.code ?? '';
  const own = isOwnMessage(msg) ? msg : null;

  const make = (kind: LotusErrorKind, fallback = GENERIC[kind]) => new LotusError(kind, own ?? fallback, { code, cause: e });

  if (/Failed to fetch|NetworkError|Load failed|fetch failed|ECONNREFUSED|ETIMEDOUT/i.test(msg)) return new LotusError('network', GENERIC.network, { cause: e });
  if (code === 'PT429' || err.status === 429) return make('rate_limited');
  if (code === '42P01' || code === 'PGRST205' || code === 'PGRST202' || code === '42883' || code === '42703' || /does not exist|schema cache/i.test(msg))
    return new LotusError(
      'not_configured',
      feature ? `${feature} is not set up yet. Please run the LOTUS database migrations in Supabase.` : GENERIC.not_configured,
      { code, cause: e },
    );
  if (code === 'PGRST301' || code === 'PGRST302' || /JWT expired|invalid JWT|Auth session missing|Please log in again/i.test(msg))
    return new LotusError('unauthenticated', GENERIC.unauthenticated, { code, cause: e });
  if (code === '42501' || err.status === 401 || err.status === 403) {
    if (/row-level security/i.test(msg)) return new LotusError('forbidden', GENERIC.forbidden, { code, cause: e });
    return make('forbidden');
  }
  if (code === 'PGRST116' || code === 'P0002' || err.status === 404) return make('not_found');
  if (code === '23505') return make('conflict');
  if (['23514', '23502', '22001', '22023', '22P02', '22007', '22008', '23503', 'P0001'].includes(code)) return make('validation');
  if (own) return new LotusError('server', own, { code, cause: e });
  return new LotusError('server', GENERIC.server, { code, cause: e });
}

/** Throws a LotusError when a Supabase result has an error; otherwise returns the data. */
export function unwrap<T>(res: { data: T; error: PgLike | null }, feature?: string): T {
  if (res.error) throw toLotusError(res.error, feature);
  return res.data;
}
