'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import type { AdminMember, AdminRole, Badge, Course } from '@/lib/lotus';
import { ADMIN_ROLE_LABELS, CREATOR_STATUS_LABELS, type CreatorApplicationStatus } from '@/lib/lotus';
import Avatar from '@/components/app/Avatar';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import shell from '@/components/app/shell.module.css';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import styles from './admin.module.css';
import { useAdminRole } from './AdminShell';
import panel from './panel.module.css';

const PAGE = 50;
const joined = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

function creatorLabel(s: string | null) {
  if (!s) return 'Member';
  return CREATOR_STATUS_LABELS[s as CreatorApplicationStatus] ?? s;
}

/**
 * Admin > Members: search members, see their private login email and account status,
 * verify, suspend or reactivate them, manage admin roles (Super Admin only), and award
 * courses and badges. Every call is checked again in the database (admin_list_members,
 * admin_member_status, set_member_suspended, set_admin_role, set_profile_verified and
 * the admin-only RLS on courses/badges).
 */
export function MembersPanel() {
  const { api, notify } = useSession();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const first = useLoad(() => api.listMembers(search, 0), [api, search]);
  const [more, setMore] = useState<AdminMember[]>([]);
  const [done, setDone] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [open, setOpen] = useState<AdminMember | null>(null);


  const rows = [...(first.data ?? []), ...more];
  const canMore = !done && (first.data?.length ?? 0) === PAGE && (more.length === 0 || more.length % PAGE === 0);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const page = await api.listMembers(search, rows.length);
      setMore((m) => [...m, ...page]);
      if (page.length < PAGE) setDone(true);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not load more members.', 'error');
    } finally {
      setLoadingMore(false);
    }
  };

  const patch = (id: string, change: Partial<AdminMember>) => {
    first.setData((d) => d?.map((m) => (m.id === id ? { ...m, ...change } : m)) ?? d);
    setMore((d) => d.map((m) => (m.id === id ? { ...m, ...change } : m)));
    setOpen((o) => (o && o.id === id ? { ...o, ...change } : o));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    // A new search starts paging again.
    setMore([]);
    setDone(false);
    setSearch(query.trim());
  };

  return (
    <section className={styles.page} aria-label="Members">
      <form className={ui.card} onSubmit={submit} role="search" style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
        <label htmlFor="member-search" className="sr-only">
          Search members
        </label>
        <input
          id="member-search"
          className={ui.input}
          style={{ flex: '1 1 24rem' }}
          type="search"
          value={query}
          maxLength={80}
          placeholder="Search by name, username or email"
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="submit" className={shell.primaryBtn}>
          Search
        </button>
      </form>

      {first.loading && <Loading label="Loading members" />}
      {first.error && <ErrorState message={first.error} onRetry={first.reload} />}
      {!first.loading && !first.error && rows.length === 0 && (
        <div className={ui.card}>
          <EmptyState title={search ? 'No members match' : 'No members yet'} text={search ? 'Try a different name, username or email.' : undefined} />
        </div>
      )}

      {rows.length > 0 && (
        <div className={ui.card}>
          <div style={{ overflowX: 'auto' }}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Member</th>
                  <th scope="col">Email</th>
                  <th scope="col">Account</th>
                  <th scope="col">Role</th>
                  <th scope="col">Posts</th>
                  <th scope="col">Joined</th>
                  <th scope="col">Last sign-in</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((m) => (
                  <tr key={m.id}>
                    <td data-label="">
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
                        <Avatar user={m} size={32} link={!!m.username} />
                        <span>
                          <b>{m.fullName || 'Unnamed member'}</b>
                          {m.username && <small style={{ display: 'block', color: 'var(--muted)' }}>@{m.username}</small>}
                        </span>
                      </span>
                    </td>
                    <td data-label="Email" style={{ wordBreak: 'break-all' }}>{m.email || '—'}</td>
                    <td data-label="Account">
                      <AccountPill member={m} />
                    </td>
                    <td data-label="Role">
                      {[roleLabel(m.adminRole), m.isVerified && 'Verified', m.creatorStatus && `Creator: ${creatorLabel(m.creatorStatus)}`].filter(Boolean).join(' · ')}
                    </td>
                    <td data-label="Posts">{m.postCount}</td>
                    <td data-label="Joined">{joined(m.joinedAt)}</td>
                    <td data-label="Last sign-in">{m.lastSignInAt ? joined(m.lastSignInAt) : '—'}</td>
                    <td data-label="">
                      <button type="button" className={styles.btn} onClick={() => setOpen(m)} aria-label={`Manage ${m.fullName || m.username}`}>
                        Manage
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {canMore && (
            <div className={styles.actions}>
              <button type="button" className={styles.btn} onClick={loadMore} disabled={loadingMore}>
                {loadingMore ? 'Loading…' : 'Load more'}
              </button>
            </div>
          )}
        </div>
      )}

      {open && <MemberModal member={open} onClose={() => setOpen(null)} onChange={(c) => patch(open.id, c)} />}
    </section>
  );
}

const roleLabel = (r: AdminRole | null) => (r ? ADMIN_ROLE_LABELS[r] : 'Member');

function AccountPill({ member: m }: { member: AdminMember }) {
  return <span className={`${panel.pill} ${m.suspended ? panel.pillOff : ''}`}>{m.suspended ? 'Suspended' : 'Active'}</span>;
}

function MemberModal({ member: m, onClose, onChange }: { member: AdminMember; onClose: () => void; onChange: (c: Partial<AdminMember>) => void }) {
  const { api, notify, me } = useSession();
  const myRole = useAdminRole();
  const isMe = me.id === m.id;
  const [suspending, setSuspending] = useState(false);
  const [reason, setReason] = useState('');
  const [newRole, setNewRole] = useState<AdminRole | 'none'>(m.adminRole ?? 'none');
  const courses = useLoad(() => api.listCourses(m.id), [api, m.id]);
  const badges = useLoad(() => api.listBadges(m.id), [api, m.id]);
  const [busy, setBusy] = useState(false);
  const [course, setCourse] = useState({ title: '', provider: 'LOTUS', progress: '0' });
  const [badge, setBadge] = useState({ name: '', description: '' });

  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      notify(ok);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'That did not work. Please try again.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const suspend = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api.setMemberSuspended(m.id, true, reason);
      onChange({ suspended: true, suspendedReason: reason.trim() });
      setSuspending(false);
      setReason('');
    }, 'Account suspended. The member can no longer use LOTUS.');
  };
  const reactivate = () =>
    window.confirm(`Reactivate ${m.fullName || m.username}'s account?`) &&
    run(async () => {
      await api.setMemberSuspended(m.id, false);
      onChange({ suspended: false, suspendedReason: null });
    }, 'Account reactivated.');
  const saveRole = () => {
    const label = newRole === 'none' ? 'Member (no admin access)' : ADMIN_ROLE_LABELS[newRole];
    if (!window.confirm(`Change ${m.fullName || m.username}'s role to ${label}?`)) return;
    run(async () => {
      await api.setAdminRole(m.id, newRole);
      onChange({ adminRole: newRole === 'none' ? null : newRole, isAdmin: newRole !== 'none' });
    }, 'Role updated.');
  };

  const toggleVerified = () =>
    run(async () => {
      await api.setProfileVerified(m.id, !m.isVerified);
      onChange({ isVerified: !m.isVerified });
    }, m.isVerified ? 'Verification removed.' : 'Member verified.');

  const addCourse = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api.awardCourse(m.id, { title: course.title, provider: course.provider, progress: Number(course.progress) });
      setCourse({ title: '', provider: 'LOTUS', progress: '0' });
      courses.reload();
    }, 'Course added.');
  };
  const addBadge = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api.awardBadge(m.id, badge);
      setBadge({ name: '', description: '' });
      badges.reload();
    }, 'Badge awarded.');
  };
  const removeCourse = (c: Course) =>
    window.confirm(`Remove the course “${c.title}”?`) &&
    run(async () => {
      await api.removeCourse(c.id);
      courses.reload();
    }, 'Course removed.');
  const removeBadge = (b: Badge) =>
    window.confirm(`Remove the badge “${b.name}”?`) &&
    run(async () => {
      await api.removeBadge(b.id);
      badges.reload();
    }, 'Badge removed.');

  return (
    <Modal title={m.fullName || `@${m.username}`} onClose={onClose} wide>
      <div className={styles.details} style={{ marginTop: 0, borderTop: 0, paddingTop: 0 }}>
        <div className={styles.row}>
          <span>Username</span>
          <span>
            {m.username ? (
              <>
                @{m.username} · <Link href={`/profile/${m.username}`}>View profile</Link>
              </>
            ) : (
              '—'
            )}
          </span>
        </div>
        <div className={styles.row}>
          <span>Email (private)</span>
          <span style={{ wordBreak: 'break-all' }}>{m.email || '—'}</span>
        </div>
        <div className={styles.row}>
          <span>Present Address</span>
          <span>{m.location || '—'}</span>
        </div>
        <div className={styles.row}>
          <span>Creator status</span>
          <span>{creatorLabel(m.creatorStatus)}</span>
        </div>
        <div className={styles.row}>
          <span>Joined</span>
          <span>
            {joined(m.joinedAt)} · last sign-in {m.lastSignInAt ? joined(m.lastSignInAt) : 'not recorded'}
          </span>
        </div>
        <div className={styles.row}>
          <span>Account status</span>
          <span>
            <AccountPill member={m} />
            {m.suspended && m.suspendedReason ? <span className={styles.reason}> Reason: {m.suspendedReason}</span> : null}
          </span>
        </div>
        <div className={styles.row}>
          <span>Admin role</span>
          <span>{roleLabel(m.adminRole)}</span>
        </div>
      </div>

      <div className={styles.actions}>
        <button type="button" className={`${styles.btn} ${m.isVerified ? '' : styles.approve}`} onClick={toggleVerified} disabled={busy}>
          {m.isVerified ? 'Remove verification' : 'Verify member'}
        </button>
        {!isMe && !m.isAdmin && !m.suspended && (
          <button type="button" className={`${styles.btn} ${styles.reject}`} onClick={() => setSuspending((v) => !v)} aria-expanded={suspending} disabled={busy}>
            Suspend account
          </button>
        )}
        {!isMe && m.suspended && (
          <button type="button" className={`${styles.btn} ${styles.approve}`} onClick={reactivate} disabled={busy}>
            Reactivate account
          </button>
        )}
      </div>
      {!isMe && m.isAdmin && <p className={ui.hint} style={{ marginTop: '0.8rem' }}>Administrators cannot be suspended. A Super Admin must remove their admin role first.</p>}
      {isMe && <p className={ui.hint} style={{ marginTop: '0.8rem' }}>This is your own account. Your status and role can only be changed by another Super Admin.</p>}

      {suspending && (
        <form className={styles.rejectBox} onSubmit={suspend}>
          <label>
            Reason for the suspension (kept in the audit log)
            <textarea value={reason} onChange={(e) => setReason(e.target.value.slice(0, 500))} rows={3} maxLength={500} required autoFocus placeholder="e.g. Repeated spam in comments after two warnings." />
          </label>
          <p className={ui.hint}>The member will not be able to use LOTUS until the account is reactivated. Nothing they posted is deleted.</p>
          <div className={styles.actions} style={{ marginTop: 0 }}>
            <button type="submit" className={`${styles.btn} ${styles.reject}`} disabled={busy || !reason.trim()}>
              {busy ? 'Saving…' : 'Confirm suspension'}
            </button>
            <button type="button" className={styles.btn} onClick={() => setSuspending(false)} disabled={busy}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <h3 style={{ marginTop: '2.4rem', fontSize: '1.6rem' }}>Admin role</h3>
      {myRole === 'super_admin' && !isMe ? (
        <div className={styles.actions} style={{ marginTop: '0.8rem' }}>
          <label>
            <span className="sr-only">Admin role</span>
            <select className={styles.statusSelect} value={newRole} onChange={(e) => setNewRole(e.target.value as AdminRole | 'none')} disabled={busy || m.suspended}>
              <option value="none">Member (no admin access)</option>
              <option value="admin">Admin</option>
              <option value="super_admin">Super Admin</option>
            </select>
          </label>
          <button type="button" className={styles.btn} onClick={saveRole} disabled={busy || m.suspended || newRole === (m.adminRole ?? 'none')}>
            Save role
          </button>
          {m.suspended && <span className={ui.hint}>Reactivate the account before giving it an admin role.</span>}
        </div>
      ) : (
        <p className={ui.hint}>{isMe ? 'You cannot change your own role.' : 'Only a Super Admin can change admin roles.'}</p>
      )}

      <h3 style={{ marginTop: '2.4rem', fontSize: '1.6rem' }}>Courses</h3>
      {courses.loading && <Loading lines={2} />}
      {courses.error && <ErrorState message={courses.error} onRetry={courses.reload} />}
      {courses.data?.length === 0 && <p className={ui.hint}>No courses yet.</p>}
      <ul className={ui.list}>
        {courses.data?.map((c) => (
          <li key={c.id} className={ui.listRow}>
            <span className={ui.listMain}>
              <b>{c.title}</b>
              <small>
                {c.provider || 'LOTUS'} · {c.progress}% complete
              </small>
            </span>
            <button type="button" className={`${styles.btn} ${styles.reject}`} onClick={() => removeCourse(c)} disabled={busy}>
              Remove
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={addCourse} style={{ display: 'flex', gap: '0.8rem', flexWrap: 'wrap', marginTop: '1rem' }}>
        <input className={ui.input} style={{ flex: '2 1 20rem' }} aria-label="Course title" placeholder="Course title" maxLength={140} required value={course.title} onChange={(e) => setCourse({ ...course, title: e.target.value })} />
        <input className={ui.input} style={{ flex: '1 1 12rem' }} aria-label="Provider" placeholder="Provider" maxLength={80} value={course.provider} onChange={(e) => setCourse({ ...course, provider: e.target.value })} />
        <input className={ui.input} style={{ flex: '0 1 10rem' }} aria-label="Progress percent" type="number" min={0} max={100} value={course.progress} onChange={(e) => setCourse({ ...course, progress: e.target.value })} />
        <button type="submit" className={styles.btn} disabled={busy || !course.title.trim()}>
          Add course
        </button>
      </form>

      <h3 style={{ marginTop: '2.4rem', fontSize: '1.6rem' }}>Badges</h3>
      {badges.loading && <Loading lines={2} />}
      {badges.error && <ErrorState message={badges.error} onRetry={badges.reload} />}
      {badges.data?.length === 0 && <p className={ui.hint}>No badges yet.</p>}
      <ul className={ui.list}>
        {badges.data?.map((b) => (
          <li key={b.id} className={ui.listRow}>
            <span className={ui.listMain}>
              <b>{b.name}</b>
              {b.description && <small>{b.description}</small>}
            </span>
            <button type="button" className={`${styles.btn} ${styles.reject}`} onClick={() => removeBadge(b)} disabled={busy}>
              Remove
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={addBadge} style={{ display: 'flex', gap: '0.8rem', flexWrap: 'wrap', marginTop: '1rem' }}>
        <input className={ui.input} style={{ flex: '1 1 16rem' }} aria-label="Badge name" placeholder="Badge name" maxLength={80} required value={badge.name} onChange={(e) => setBadge({ ...badge, name: e.target.value })} />
        <input className={ui.input} style={{ flex: '2 1 20rem' }} aria-label="Badge description" placeholder="Why it was earned (optional)" maxLength={300} value={badge.description} onChange={(e) => setBadge({ ...badge, description: e.target.value })} />
        <button type="submit" className={styles.btn} disabled={busy || !badge.name.trim()}>
          Award badge
        </button>
      </form>
    </Modal>
  );
}
