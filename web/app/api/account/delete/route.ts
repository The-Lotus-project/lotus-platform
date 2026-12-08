import { cookies } from 'next/headers';
import { handleAccountDeletion } from '@/lib/server/accountDeletion';
import { serviceRoleClient } from '@/lib/server/supabaseAdmin';
import { createClient } from '@/utils/supabase/server';

/**
 * POST /api/account/delete   body: { "confirm": "DELETE" }
 * Deletes the signed-in member's account. Needs SUPABASE_SERVICE_ROLE_KEY on the
 * server; without it the route answers 501 and the Settings page says so.
 */
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  return handleAccountDeletion(req, {
    currentUserId: async () => {
      const supabase = createClient(await cookies());
      // getUser() asks Supabase Auth to verify the session; it is not just read from the cookie.
      const { data } = await supabase.auth.getUser();
      return data.user?.id ?? null;
    },
    admin: serviceRoleClient(),
  });
}
