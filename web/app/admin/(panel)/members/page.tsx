import type { Metadata } from 'next';
import { MembersPanel } from '@/modules/admin/MembersPanel';
import panel from '@/modules/admin/panel.module.css';

export const metadata: Metadata = { title: 'Members' };

export default function AdminMembersPage() {
  return (
    <div className={panel.page}>
      <header className={panel.pageHead}>
        <div>
          <h1>Members</h1>
          <p>Find members, view their profile and account status, verify, suspend or reactivate them, and manage admin roles.</p>
        </div>
      </header>
      <MembersPanel />
    </div>
  );
}
