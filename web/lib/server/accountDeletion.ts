/**
 * SERVER ONLY. Deletes the signed-in member's account.
 *
 * 1. The member is identified from their own session (never from the request body).
 * 2. Their files in the public buckets are removed through the Storage API.
 * 3. The auth user is deleted with the service role; the database cascades
 *    remove their profile, posts, comments, reactions, stories, messages and
 *    listings (foreign keys ON DELETE CASCADE).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { errorResponse, okResponse, sameOrigin } from './http';

export const MEMBER_BUCKETS = ['avatars', 'covers', 'post-images', 'stories', 'certificates', 'market-images', 'reels'] as const;

export interface AccountDeletionDeps {
  /** The signed-in member's id from their verified session, or null. */
  currentUserId: () => Promise<string | null>;
  /** Service-role client, or null when SUPABASE_SERVICE_ROLE_KEY is not set. */
  admin: SupabaseClient | null;
}

async function removeFolder(admin: SupabaseClient, bucket: string, folder: string) {
  // Best effort: a failure here must not keep the account alive; orphan cleanup catches leftovers.
  for (let round = 0; round < 20; round++) {
    const { data, error } = await admin.storage.from(bucket).list(folder, { limit: 100 });
    if (error || !data?.length) return;
    const paths = data.filter((f) => f.name).map((f) => `${folder}/${f.name}`);
    if (!paths.length) return;
    const res = await admin.storage.from(bucket).remove(paths);
    if (res.error) return;
  }
}

export async function handleAccountDeletion(req: Request, deps: AccountDeletionDeps): Promise<Response> {
  if (!sameOrigin(req)) return errorResponse('forbidden', 'This request must come from the LOTUS website.');
  let body: { confirm?: unknown } = {};
  try {
    body = (await req.json()) as { confirm?: unknown };
  } catch {
    return errorResponse('validation', 'Type DELETE to confirm.');
  }
  if (body.confirm !== 'DELETE') return errorResponse('validation', 'Type DELETE to confirm.');

  const uid = await deps.currentUserId();
  if (!uid) return errorResponse('unauthenticated', 'Please log in again.');
  if (!deps.admin) return errorResponse('not_configured', 'Account deletion is not switched on yet. Please contact LOTUS support.');

  for (const bucket of MEMBER_BUCKETS) await removeFolder(deps.admin, bucket, uid);
  const { error } = await deps.admin.auth.admin.deleteUser(uid);
  if (error) {
    console.error('[account-delete] deleteUser failed', { uid, code: error.status });
    return errorResponse('server', 'Your account could not be deleted. Please try again.');
  }
  return okResponse();
}
