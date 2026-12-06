import type { Metadata } from 'next';
import { AuditPanel } from '@/modules/admin/AdminPanels';
import panel from '@/modules/admin/panel.module.css';

export const metadata: Metadata = { title: 'Audit Logs' };

export default function AdminAuditLogsPage() {
  return (
    <div className={panel.page}>
      <header className={panel.pageHead}>
        <div>
          <h1>Audit Logs</h1>
          <p>Every administrative change, newest first: role changes, suspensions, creator decisions, moderation and the Main Website Switch.</p>
        </div>
      </header>
      <AuditPanel />
    </div>
  );
}
