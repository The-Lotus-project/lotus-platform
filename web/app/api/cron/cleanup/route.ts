import { handleCleanup } from '@/lib/server/cleanup';
import { serviceRoleClient } from '@/lib/server/supabaseAdmin';

/**
 * Scheduled cleanup of expired stories and unreferenced uploads.
 * Call with header  Authorization: Bearer <CRON_SECRET>  (Vercel Cron does this
 * automatically when CRON_SECRET is set; vercel.json schedules it hourly).
 */
export const dynamic = 'force-dynamic';

const run = (req: Request) => handleCleanup(req, { admin: serviceRoleClient(), cronSecret: process.env.CRON_SECRET });
export const GET = run;
export const POST = run;
