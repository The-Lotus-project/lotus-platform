import { ADMIN_ROLE_LABELS, type AdminRole, type AuditEntry } from '@/lib/lotus';

const ROLE = (r: unknown) => (r === 'none' ? 'Member' : ADMIN_ROLE_LABELS[r as AdminRole] ?? String(r));
const THING: Record<string, string> = {
  admin_user: 'an administrator',
  announcement: 'an announcement',
  community: 'a community',
  community_post: 'a community post',
  listing: 'a marketplace listing',
  comment: 'a comment',
  post: 'a post',
  reel: 'a reel',
  story: 'a story',
  badge: 'a badge',
  course: 'a course',
  event: 'an event',
  market_category: 'a marketplace category',
};

/** Plain-language description of an audit log entry, e.g. "Turned the website OFF". */
export function auditLabel(e: Pick<AuditEntry, 'action' | 'targetType' | 'details'>): string {
  const [kind, what = ''] = e.action.split('.');
  const d = e.details ?? {};
  switch (kind) {
    case 'website':
      if (what === 'maintenance_notice') return 'Changed the maintenance message';
      return what === 'offline' ? 'Turned the website OFF' : 'Turned the website ON';
    case 'backup':
      return `Recorded a backup (${String(d.result ?? '')})`;
    case 'support':
      return what === 'broadcast' ? `Sent a notice to ${String(d.recipients ?? '')} members` : `Marked a support request ${String(d.status ?? '').replace('_', ' ')}`;
    case 'admin':
      if (what === 'profile_update') return 'Updated their admin profile';
      return `Changed admin role: ${ROLE(d.from)} → ${ROLE(d.to)}`;
    case 'member':
      return what === 'suspend' ? 'Suspended an account' : 'Reactivated an account';
    case 'creator_application':
      return what === 'approved'
        ? 'Approved a creator application'
        : what === 'rejected'
          ? 'Rejected a creator application'
          : what === 'under_review'
            ? 'Marked a creator application under review'
            : 'Moved a creator application back to pending';
    case 'moderation':
      return `${what === 'hide' ? 'Hid' : what === 'unhide' || what === 'restore' ? 'Restored' : what === 'delete' ? 'Deleted' : 'Changed'} ${THING[e.targetType] ?? 'an item'}`;
    case 'report':
      return what === 'dismissed' ? 'Dismissed a report' : what === 'actioned' ? 'Acted on a report' : 'Updated a report';
    case 'community':
      return 'Changed a community role';
    case 'insert':
      return `Added ${THING[what] ?? what}`;
    case 'update':
      return `Changed ${THING[what] ?? what}`;
    case 'delete':
      return `Removed ${THING[what] ?? what}`;
    default:
      return e.action;
  }
}

/** Extra detail worth showing next to the label (reason or note), if any. */
export function auditNote(e: Pick<AuditEntry, 'details'>): string | null {
  const d = e.details ?? {};
  for (const k of ['reason', 'note'] as const) if (typeof d[k] === 'string' && d[k]) return d[k] as string;
  return null;
}
