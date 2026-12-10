/**
 * SERVER ONLY. Scheduled cleanup:
 *   - deletes stories that expired more than an hour ago, and their files;
 *   - removes files nobody references any more (older than a day).
 * Database rows are chosen by SQL functions that only the service role may run;
 * files are removed through the Storage API (Supabase does not allow deleting
 * storage objects with SQL).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { errorResponse, okResponse, safeEqual } from './http';

export const CLEANUP_BUCKETS = ['stories', 'post-images', 'avatars', 'covers', 'certificates', 'market-images', 'reels', 'message-attachments'] as const;

export interface CleanupDeps {
  admin: SupabaseClient | null;
  cronSecret: string | undefined;
}

export async function handleCleanup(req: Request, deps: CleanupDeps): Promise<Response> {
  if (!deps.cronSecret || deps.cronSecret.length < 16) return errorResponse('not_configured', 'CRON_SECRET is not set (16+ characters).');
  const auth = req.headers.get('authorization') ?? '';
  if (!safeEqual(auth, `Bearer ${deps.cronSecret}`)) return errorResponse('unauthenticated', 'Missing or wrong cron secret.');
  if (!deps.admin) return errorResponse('not_configured', 'SUPABASE_SERVICE_ROLE_KEY is not set.');
  const admin = deps.admin;

  const report: Record<string, number> = { storiesDeleted: 0 };
  const expired = await admin.rpc('purge_expired_stories', { p_grace: '1 hour', p_limit: 500 });
  if (expired.error) return errorResponse('server', `purge_expired_stories failed (${expired.error.code ?? 'error'}).`);
  const storyFiles = ((expired.data ?? []) as { bucket: string; path: string | null }[]).filter((r) => r.path).map((r) => r.path as string);
  report.storiesDeleted = (expired.data ?? []).length;
  if (storyFiles.length) await admin.storage.from('stories').remove(storyFiles);

  for (const bucket of CLEANUP_BUCKETS) {
    const res = await admin.rpc('list_orphaned_media', { p_bucket: bucket, p_older_than: '1 day', p_limit: 200 });
    if (res.error) {
      report[`${bucket}:error`] = 1;
      continue;
    }
    const paths = ((res.data ?? []) as { path: string }[]).map((r) => r.path);
    if (paths.length) {
      const rm = await admin.storage.from(bucket).remove(paths);
      report[bucket] = rm.error ? 0 : paths.length;
    } else report[bucket] = 0;
  }
  // Remembered for Admin Panel > System & Infrastructure (scheduled job status). Best effort.
  try {
    await admin
      .from('app_settings')
      .upsert({ key: 'cron_cleanup_last_run', value: JSON.stringify({ at: new Date().toISOString(), report }).slice(0, 500), updated_at: new Date().toISOString() });
  } catch {
    /* the cleanup itself succeeded */
  }
  return okResponse({ report });
}
