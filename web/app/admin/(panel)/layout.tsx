import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import AdminShell from '@/modules/admin/AdminShell';
import { readGate } from '@/lib/server/siteGate';
import { createClient } from '@/utils/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * Every Admin Panel page. Checked on the server here as well as in the middleware,
 * and every action is checked again in the database, so hiding a link is never the protection.
 */
export default async function AdminPanelLayout({ children }: { children: ReactNode }) {
  const supabase = createClient(await cookies());
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect('/admin/login');
  const result = await readGate(supabase, true);
  if (result.state === 'error') redirect('/maintenance');
  if (!result.gate.isAdmin) redirect('/admin/access-denied');
  return <AdminShell role={result.gate.role ?? 'admin'}>{children}</AdminShell>;
}
