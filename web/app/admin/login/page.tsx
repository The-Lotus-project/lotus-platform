import type { Metadata } from 'next';
import { Suspense } from 'react';
import AdminLogin from '@/modules/admin/AdminLogin';

export const metadata: Metadata = { title: 'Administrator sign in' };

/** Administrator sign-in. Stays available while the Main Website Switch is OFF. */
export default function AdminLoginPage() {
  return (
    <Suspense>
      <AdminLogin />
    </Suspense>
  );
}
