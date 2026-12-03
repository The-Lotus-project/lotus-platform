'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CREATOR_STATUS_LABELS, type CreatorApplication, type CreatorApplicationStatus } from '@/lib/lotus';
import Avatar from '@/components/app/Avatar';
import { useSession } from '@/components/app/SessionProvider';
import shell from '@/components/app/shell.module.css';
import { StatusPill } from '@/components/creator/CreatorApplicationModal';
import creator from '@/components/creator/creator.module.css';
import { AnnouncementsPanel, AuditPanel, FeedbackPanel, ReportsPanel } from './AdminPanels';
import { MembersPanel } from './MembersPanel';
import styles from './admin.module.css';

type Section = 'creators' | 'members' | 'reports' | 'announcements' | 'feedback' | 'audit';
const SECTIONS: { id: Section; label: string; text: string }[] = [
  { id: 'creators', label: 'Creator Applications', text: 'Review members who want to publish on LOTUS.' },
  { id: 'members', label: 'Members', text: 'Find members, verify them, and award courses and badges.' },
  { id: 'reports', label: 'Reports', text: 'Content members reported. Hide or delete it, or dismiss the report.' },
  { id: 'announcements', label: 'Announcements', text: 'What the Ad / Announcement slot in the right rail shows, and when.' },
  { id: 'feedback', label: 'Feedback', text: 'Ideas, problems and praise sent from the Feedback page.' },
  { id: 'audit', label: 'Audit log', text: 'Every admin change and moderation action, newest first.' },
];

/** Admin Dashboard: section switcher; every section is also enforced in the database. */
export default function AdminDashboard() {
  const { creator: access } = useSession();
  const [section, setSection] = useState<Section>('creators');
  if (section === 'creators' || !access?.isAdmin)
    return (
      <>
        {access?.isAdmin && <SectionNav section={section} onChange={setSection} />}
        <CreatorApplications />
      </>
    );
  const current = SECTIONS.find((x) => x.id === section)!;
  return (
    <div className={styles.page}>
      <SectionNav section={section} onChange={setSection} />
      <header className={styles.head} style={{ paddingBottom: '1.6rem' }}>
        <h1>{current.label}</h1>
        <p>{current.text}</p>
      </header>
      {section === 'members' && <MembersPanel />}
      {section === 'reports' && <ReportsPanel />}
      {section === 'announcements' && <AnnouncementsPanel />}
      {section === 'feedback' && <FeedbackPanel />}
      {section === 'audit' && <AuditPanel />}
    </div>
  );
}

function SectionNav({ section, onChange }: { section: Section; onChange: (s: Section) => void }) {
  return (
    <nav className={`${styles.head} ${styles.sectionNav}`} aria-label="Admin sections">
      <div className={styles.tabs} style={{ marginTop: 0, borderTop: 0 }}>
        {SECTIONS.map((x) => (
          <button key={x.id} type="button" className={`${styles.tab} ${section === x.id ? styles.tabOn : ''}`} aria-current={section === x.id ? 'page' : undefined} onClick={() => onChange(x.id)}>
            {x.label}
          </button>
        ))}
      </div>
    </nav>
  );
}

type Filter = CreatorApplicationStatus | 'all';
const FILTERS: Filter[] = ['pending', 'under_review', 'approved', 'rejected', 'all'];
const STATUSES = Object.keys(CREATOR_STATUS_LABELS) as CreatorApplicationStatus[];

const fmt = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

/** Admin Dashboard → Creator Applications: review, approve, reject (with reason) or change the status. */
function CreatorApplications() {
  const { api, creator: access, refreshCreator } = useSession();
  const [apps, setApps] = useState<CreatorApplication[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('pending');

  // Re-check admin rights on arrival instead of trusting a cached flag.
  useEffect(() => {
    refreshCreator().catch((e) => setError(e instanceof Error ? e.message : 'Could not check your permissions.'));
  }, [refreshCreator]);

  const load = useCallback(async () => {
    setError(null);
    try {
      setApps(await api.listCreatorApplications());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load applications.');
    }
  }, [api]);

  useEffect(() => {
    if (access?.isAdmin) load();
  }, [access?.isAdmin, load]);

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: 0, pending: 0, under_review: 0, approved: 0, rejected: 0 };
    for (const a of apps ?? []) {
      c.all++;
      c[a.status]++;
    }
    return c;
  }, [apps]);

  const shown = (apps ?? []).filter((a) => filter === 'all' || a.status === filter);

  if (error && !apps)
    return (
      <div className={styles.state} role="alert">
        <p>{error}</p>
        <button type="button" className={shell.primaryBtn} onClick={() => (access?.isAdmin ? load() : refreshCreator().catch(() => undefined))}>
          Try again
        </button>
      </div>
    );

  if (!access)
    return (
      <div className={styles.state} aria-busy="true">
        <span className={shell.spinner} />
      </div>
    );

  if (!access.isAdmin)
    return (
      <div className={styles.state}>
        <p>The Admin Dashboard is only available to LOTUS administrators.</p>
        <Link href="/feed" className={shell.primaryBtn}>
          Back to Feed
        </Link>
      </div>
    );

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h1>Admin Dashboard</h1>
        <p>Creator Applications – review members who want to publish on LOTUS.</p>
        <nav className={styles.tabs} aria-label="Filter applications">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              className={`${styles.tab} ${filter === f ? styles.tabOn : ''}`}
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
            >
              {f === 'all' ? 'All' : CREATOR_STATUS_LABELS[f]}
              <span className={styles.count}>{counts[f]}</span>
            </button>
          ))}
        </nav>
      </header>

      {!apps && (
        <div className={styles.state} aria-busy="true">
          <span className={shell.spinner} />
        </div>
      )}

      {apps && shown.length === 0 && (
        <div className={styles.state}>
          <p>{filter === 'all' ? 'No applications yet.' : `No ${CREATOR_STATUS_LABELS[filter].toLowerCase()} applications.`}</p>
        </div>
      )}

      {shown.map((a) => (
        <ApplicationCard
          key={a.id}
          app={a}
          onChanged={(status, reason) =>
            setApps((cur) =>
              (cur ?? []).map((x) =>
                x.id === a.id
                  ? { ...x, status, rejectionReason: status === 'rejected' ? reason ?? null : null, reviewedAt: new Date().toISOString() }
                  : x,
              ),
            )
          }
        />
      ))}
    </div>
  );
}

function ApplicationCard({
  app,
  onChanged,
}: {
  app: CreatorApplication;
  onChanged: (status: CreatorApplicationStatus, reason?: string) => void;
}) {
  const { api, notify } = useSession();
  const [open, setOpen] = useState(app.status === 'pending' || app.status === 'under_review');
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const change = async (status: CreatorApplicationStatus, why?: string) => {
    if (status === 'rejected' && !why?.trim()) {
      setRejecting(true);
      setError('Please give a reason for the rejection.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.reviewCreatorApplication(app.id, status, why);
      onChanged(status, why?.trim());
      setRejecting(false);
      setReason('');
      notify(
        status === 'approved'
          ? `${app.fullName} is now a LOTUS Content Creator.`
          : status === 'rejected'
            ? `Application rejected. ${app.fullName} has been notified.`
            : `Status changed to ${CREATOR_STATUS_LABELS[status]}.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update the application.');
    } finally {
      setBusy(false);
    }
  };

  const person = app.applicant ?? { username: app.username, fullName: app.fullName || app.username, avatarUrl: null };

  return (
    <article className={styles.card} aria-label={`Application from ${app.fullName}`}>
      <div className={styles.appHead}>
        <Avatar user={person} size={48} link={!!app.applicant} />
        <div className={styles.who}>
          <b>{app.fullName || 'Member'}</b>
          <small>
            @{app.username} · {app.email}
          </small>
        </div>
        <span className={styles.date}>Submitted {fmt(app.createdAt)}</span>
        <StatusPill status={app.status} />
      </div>

      {open && (
        <div className={styles.details}>
          <div className={styles.row}>
            <span>Location</span>
            <span>
              {app.stateCity}, {app.country}
            </span>
          </div>
          <div className={styles.row}>
            <span>Spiritual interests</span>
            <Chips items={app.spiritualInterests} />
          </div>
          <div className={styles.row}>
            <span>Content categories</span>
            <Chips items={app.contentCategories} />
          </div>
          <div className={styles.row}>
            <span>Content sources</span>
            <Chips items={app.contentSources} />
          </div>
          <div className={styles.row}>
            <span>Declarations</span>
            <span>All community guideline declarations and the accuracy confirmation accepted.</span>
          </div>
          <div className={styles.row}>
            <span>Why a creator</span>
            <span className={styles.motivation}>{app.motivation || '—'}</span>
          </div>
          {app.reviewedAt && (
            <div className={styles.row}>
              <span>Last reviewed</span>
              <span>{fmt(app.reviewedAt)}</span>
            </div>
          )}
          {app.status === 'rejected' && app.rejectionReason && (
            <div className={styles.row}>
              <span>Rejection reason</span>
              <span className={styles.reason}>{app.rejectionReason}</span>
            </div>
          )}
        </div>
      )}

      <div className={styles.actions}>
        {app.status !== 'approved' && (
          <button type="button" className={`${styles.btn} ${styles.approve}`} disabled={busy} onClick={() => change('approved')}>
            Approve
          </button>
        )}
        {app.status !== 'rejected' && (
          <button type="button" className={`${styles.btn} ${styles.reject}`} disabled={busy} onClick={() => setRejecting((v) => !v)} aria-expanded={rejecting}>
            Reject
          </button>
        )}
        {app.status === 'pending' && (
          <button type="button" className={styles.btn} disabled={busy} onClick={() => change('under_review')}>
            Mark Under Review
          </button>
        )}
        <label>
          <span className="sr-only" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
            Change status
          </span>
          <select
            className={styles.statusSelect}
            value={app.status}
            disabled={busy}
            onChange={(e) => {
              const s = e.target.value as CreatorApplicationStatus;
              if (s === 'rejected') setRejecting(true);
              else change(s);
            }}
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {CREATOR_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className={styles.toggle} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          {open ? 'Hide details' : 'View details'}
        </button>
      </div>

      {rejecting && (
        <div className={styles.rejectBox}>
          <label>
            Reason for rejection (sent to the member)
            <textarea
              value={reason}
              onChange={(e) => {
                setReason(e.target.value.slice(0, 1000));
                setError(null);
              }}
              rows={3}
              maxLength={1000}
              placeholder="e.g. Please add your city and choose the content sources you will use."
              autoFocus
            />
          </label>
          <div className={styles.actions} style={{ marginTop: 0 }}>
            <button type="button" className={`${styles.btn} ${styles.reject}`} disabled={busy || !reason.trim()} onClick={() => change('rejected', reason)}>
              {busy ? 'Saving…' : 'Confirm rejection'}
            </button>
            <button
              type="button"
              className={styles.btn}
              disabled={busy}
              onClick={() => {
                setRejecting(false);
                setError(null);
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && (
        <p className={styles.error} role="alert" style={{ marginTop: '1rem' }}>
          {error}
        </p>
      )}
    </article>
  );
}

function Chips({ items }: { items: string[] }) {
  return (
    <span className={creator.chips}>
      {items.map((i) => (
        <span key={i} className={creator.chip}>
          {i}
        </span>
      ))}
    </span>
  );
}
