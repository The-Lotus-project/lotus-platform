import type { Metadata } from 'next';
import AccessDenied from '@/modules/admin/AccessDenied';

export const metadata: Metadata = { title: 'Access denied' };

export default function AdminAccessDeniedPage() {
  return <AccessDenied />;
}
