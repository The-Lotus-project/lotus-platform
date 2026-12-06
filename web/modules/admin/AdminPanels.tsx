'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { AnnouncementInput, AnnouncementRecord, ContentReport, ModerationAction, ReportStatus } from '@/lib/lotus';
import Avatar from '@/components/app/Avatar';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import shell from '@/components/app/shell.module.css';
import ImageField from '@/components/ui/ImageField';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import styles from './admin.module.css';
import { auditLabel, auditNote } from './auditLabels';

const fmt = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

/* ------------------------------------------------------------------ */
/* Reports                                                             */
/* ------------------------------------------------------------------ */

const REPORT_FILTERS: (ReportStatus | 'all')[] = ['open', 'reviewing', 'actioned', 'dismissed', 'all'];
const REPORT_LABEL: Record<ReportStatus | 'all', string> = { open: 'Open', reviewing: 'Reviewing', actioned: 'Actioned', dismissed: 'Dismissed', all: 'All' };
const HIDEABLE = new Set(['post', 'comment', 'reel', 'community_post', 'listing']);
const DELETABLE = new Set(['post', 'comment', 'story', 'reel', 'listing', 'community_post', 'community', 'message']);

function targetLink(r: ContentReport): string | null {
  if (r.targetType === 'post') return `/feed?post=${r.targetId}`;
  if (r.targetType === 'listing') return `/marketplace/${r.targetId}`;
  if (r.targetType === 'community') return `/groups/${r.targetId}`;
  if (r.targetType === 'profile' && r.snapshot.username && /^[A-Za-z0-9._]+$/.test(r.snapshot.username)) return `/profile/${r.snapshot.username}`;
  return null;
}

export function ReportsPanel() {
  const { api } = useSession();
  const [filter, setFilter] = useState<ReportStatus | 'all'>('open');
  const list = useLoad(() => api.listReports(filter === 'all' ? undefined : filter), [api, filter]);

  return (
    <section className={styles.page} aria-label="Reports">
      <nav className={`${styles.head} ${styles.subTabs}`} aria-label="Filter reports">
        <div className={styles.tabs} style={{ marginTop: 0, borderTop: 0 }}>
          {REPORT_FILTERS.map((f) => (
            <button key={f} type="button" className={`${styles.tab} ${filter === f ? styles.tabOn : ''}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {REPORT_LABEL[f]}
            </button>
          ))}
        </div>
      </nav>
      {list.loading && <Loading label="Loading reports" />}
      {list.error && <ErrorState message={list.error} onRetry={list.reload} />}
      {!list.loading && !list.error && list.data?.length === 0 && (
        <div className={ui.card}>
          <EmptyState title={filter === 'open' ? 'No open reports' : 'No reports here'} text="When members report content it appears here for review." />
        </div>
      )}
      {list.data?.map((r) => (
        <ReportCard key={r.id} report={r} onDone={list.reload} />
      ))}
    </section>
  );
}

function ReportCard({ report: r, onDone }: { report: ContentReport; onDone: () => void }) {
  const { api, notify } = useSession();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const link = targetLink(r);

  const resolve = async (status: ReportStatus, action: ModerationAction = 'none') => {
    if (action === 'delete' && !window.confirm('Delete this item permanently? This cannot be undone.')) return;
    setBusy(true);
    setError(null);
    try {
      await api.resolveReport(r.id, status, action, note);
      notify(status === 'dismissed' ? 'Report dismissed. The reporter has been told.' : status === 'actioned' ? 'Done. The reporter has been told.' : 'Report updated.');
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update the report.');
      setBusy(false);
    }
  };

  const media = Array.isArray(r.snapshot.media) ? (r.snapshot.media as string[]) : typeof r.snapshot.media === 'string' ? [r.snapshot.media] : [];

  return (
    <article className={styles.card} aria-label={`Report about a ${r.targetType}`}>
      <div className={styles.appHead}>
        {r.reporter ? <Avatar user={r.reporter} size={40} /> : <span />}
        <div className={styles.who}>
          <b>
            {r.targetType.replace('_', ' ')} · {r.reason}
          </b>
          <small>
            Reported by {r.reporter ? `@${r.reporter.username}` : 'a deleted member'} · {fmt(r.createdAt)}
          </small>
        </div>
        <span className={ui.badge}>{REPORT_LABEL[r.status]}</span>
      </div>
      <div className={styles.details}>
        <div className={styles.row}>
          <span>Reported content</span>
          <span className={styles.motivation}>{r.snapshot.text || '—'}</span>
        </div>
        {media.length > 0 && (
          <div className={styles.row}>
            <span>Media</span>
            <span className={ui.row}>
              {media.slice(0, 4).map((m) =>
                /^https:\/\//.test(m) ? (
                  <a key={m} href={m} target="_blank" rel="noopener noreferrer">
                    Open file
                  </a>
                ) : (
                  <span key={m}>Private attachment</span>
                ),
              )}
            </span>
          </div>
        )}
        {r.details && (
          <div className={styles.row}>
            <span>Reporter’s note</span>
            <span className={styles.motivation}>{r.details}</span>
          </div>
        )}
        {r.resolution && (
          <div className={styles.row}>
            <span>Moderator note</span>
            <span className={styles.motivation}>{r.resolution}</span>
          </div>
        )}
        {link && (
          <div className={styles.row}>
            <span>Open</span>
            <Link href={link}>View it on LOTUS</Link>
          </div>
        )}
      </div>
      {(r.status === 'open' || r.status === 'reviewing') && (
        <>
          <label className={ui.field} style={{ marginTop: '1.2rem' }}>
            <span className={ui.label}>Moderator note (optional, kept in the audit log)</span>
            <input className={ui.input} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
          </label>
          <div className={styles.actions}>
            {HIDEABLE.has(r.targetType) && (
              <button type="button" className={`${styles.btn} ${styles.reject}`} disabled={busy} onClick={() => resolve('actioned', 'hide')}>
                Hide content
              </button>
            )}
            {DELETABLE.has(r.targetType) && (
              <button type="button" className={`${styles.btn} ${styles.reject}`} disabled={busy} onClick={() => resolve('actioned', 'delete')}>
                Delete content
              </button>
            )}
            {r.targetType === 'profile' && (
              <button type="button" className={`${styles.btn} ${styles.approve}`} disabled={busy} onClick={() => resolve('actioned')}>
                Mark handled
              </button>
            )}
            {r.status === 'open' && (
              <button type="button" className={styles.btn} disabled={busy} onClick={() => resolve('reviewing')}>
                Mark reviewing
              </button>
            )}
            <button type="button" className={styles.btn} disabled={busy} onClick={() => resolve('dismissed')}>
              Dismiss
            </button>
          </div>
        </>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Announcements / advertisements (right-rail slot)                    */
/* ------------------------------------------------------------------ */

const EMPTY: AnnouncementInput = { title: '', body: '', imageUrl: '', linkUrl: '', kind: 'announcement', active: true, pinned: false, startsAt: null, endsAt: null };

const toLocal = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '');
const fromLocal = (v: string) => (v ? new Date(v).toISOString() : null);

function liveState(a: AnnouncementRecord): string {
  const now = Date.now();
  if (!a.active) return 'Off';
  if (a.startsAt && new Date(a.startsAt).getTime() > now) return 'Scheduled';
  if (a.endsAt && new Date(a.endsAt).getTime() <= now) return 'Ended';
  return 'Live';
}

export function AnnouncementsPanel() {
  const { api, notify } = useSession();
  const list = useLoad(() => api.listAnnouncements(), [api]);
  const [form, setForm] = useState<(AnnouncementInput & { id?: string }) | null>(null);

  const remove = async (a: AnnouncementRecord) => {
    if (!window.confirm(`Delete “${a.title}”?`)) return;
    try {
      await api.deleteAnnouncement(a.id);
      list.setData((cur) => cur?.filter((x) => x.id !== a.id) ?? cur);
      notify('Deleted.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not delete.', 'error');
    }
  };

  return (
    <section className={styles.page} aria-label="Announcements">
      <div className={ui.card}>
        <div className={ui.spread}>
          <p className={ui.muted}>The right-rail “Ad / Announcement” slot shows the pinned, then newest, live item. With none live, the slot stays in place with its empty state.</p>
          <button type="button" className={shell.primaryBtn} onClick={() => setForm({ ...EMPTY })}>
            New
          </button>
        </div>
      </div>
      {list.loading && <Loading />}
      {list.error && <ErrorState message={list.error} onRetry={list.reload} />}
      {!list.loading && !list.error && list.data?.length === 0 && (
        <div className={ui.card}>
          <EmptyState title="No announcements yet" text="Create one to fill the Ad / Announcement slot on the Newsfeed." />
        </div>
      )}
      {list.data?.map((a) => (
        <article key={a.id} className={styles.card}>
          <div className={styles.appHead}>
            <div className={styles.who}>
              <b>{a.title}</b>
              <small>
                {a.kind === 'advertisement' ? 'Advertisement' : 'Announcement'} · {liveState(a)}
                {a.pinned && ' · Pinned'}
                {a.startsAt && ` · from ${fmt(a.startsAt)}`}
                {a.endsAt && ` · until ${fmt(a.endsAt)}`}
              </small>
            </div>
          </div>
          {a.body && <p className={styles.motivation}>{a.body}</p>}
          <div className={styles.actions}>
            <button type="button" className={styles.btn} onClick={() => setForm({ ...a })}>
              Edit
            </button>
            <button type="button" className={`${styles.btn} ${styles.reject}`} onClick={() => remove(a)}>
              Delete
            </button>
          </div>
        </article>
      ))}
      {form && (
        <AnnouncementForm
          value={form}
          onClose={() => setForm(null)}
          onSaved={(saved) => {
            list.setData((cur) => {
              const rest = (cur ?? []).filter((x) => x.id !== saved.id);
              return [saved, ...rest];
            });
            setForm(null);
            notify('Saved.');
          }}
        />
      )}
    </section>
  );
}

function AnnouncementForm({
  value,
  onClose,
  onSaved,
}: {
  value: AnnouncementInput & { id?: string };
  onClose: () => void;
  onSaved: (a: AnnouncementRecord) => void;
}) {
  const { api } = useSession();
  const [f, setF] = useState(value);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof AnnouncementInput>(k: K, v: AnnouncementInput[K]) => setF((cur) => ({ ...cur, [k]: v }));

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      onSaved(await api.saveAnnouncement(f));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
      setBusy(false);
    }
  };

  return (
    <Modal
      title={value.id ? 'Edit announcement' : 'New announcement'}
      onClose={onClose}
      wide
      footer={
        <>
          <button type="button" className={ui.btnGhost} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={shell.primaryBtn} onClick={save} disabled={busy || uploading || !f.title.trim()}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </>
      }
    >
      <div className={ui.formGrid}>
        <label className={`${ui.field} ${ui.full}`}>
          <span className={ui.label}>Title</span>
          <input className={ui.input} value={f.title} maxLength={140} onChange={(e) => set('title', e.target.value)} />
        </label>
        <label className={`${ui.field} ${ui.full}`}>
          <span className={ui.label}>Text (optional)</span>
          <textarea className={ui.textarea} value={f.body} maxLength={1000} rows={3} onChange={(e) => set('body', e.target.value)} />
        </label>
        <div className={ui.full}>
          <ImageField label="Image" value={f.imageUrl} onChange={(v) => set('imageUrl', v)} onBusy={setUploading} />
        </div>
        <label className={`${ui.field} ${ui.full}`}>
          <span className={ui.label}>Link (https://… or a LOTUS page like /vedic-calendar)</span>
          <input className={ui.input} value={f.linkUrl} onChange={(e) => set('linkUrl', e.target.value)} placeholder="https://" />
        </label>
        <label className={ui.field}>
          <span className={ui.label}>Type</span>
          <select className={ui.select} value={f.kind} onChange={(e) => set('kind', e.target.value as AnnouncementInput['kind'])}>
            <option value="announcement">Announcement</option>
            <option value="advertisement">Advertisement</option>
          </select>
        </label>
        <div className={ui.field}>
          <label className={ui.check}>
            <input type="checkbox" checked={f.active} onChange={(e) => set('active', e.target.checked)} /> Active
          </label>
          <label className={ui.check}>
            <input type="checkbox" checked={f.pinned} onChange={(e) => set('pinned', e.target.checked)} /> Pinned (shown first)
          </label>
        </div>
        <label className={ui.field}>
          <span className={ui.label}>Starts (optional)</span>
          <input className={ui.input} type="datetime-local" value={toLocal(f.startsAt)} onChange={(e) => set('startsAt', fromLocal(e.target.value))} />
        </label>
        <label className={ui.field}>
          <span className={ui.label}>Ends (optional)</span>
          <input className={ui.input} type="datetime-local" value={toLocal(f.endsAt)} onChange={(e) => set('endsAt', fromLocal(e.target.value))} />
        </label>
      </div>
      {error && (
        <p className={ui.error} role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Feedback                                                            */
/* ------------------------------------------------------------------ */

export function FeedbackPanel() {
  const { api } = useSession();
  const list = useLoad(() => api.listFeedback(), [api]);
  return (
    <section className={styles.page} aria-label="Feedback">
      {list.loading && <Loading />}
      {list.error && <ErrorState message={list.error} onRetry={list.reload} />}
      {!list.loading && !list.error && list.data?.length === 0 && (
        <div className={ui.card}>
          <EmptyState title="No feedback yet" />
        </div>
      )}
      {list.data?.map((f) => (
        <article key={f.id} className={styles.card}>
          <div className={styles.appHead}>
            {f.author ? <Avatar user={f.author} size={40} /> : <span />}
            <div className={styles.who}>
              <b>
                {f.category} {f.rating ? `· ${'★'.repeat(f.rating)}` : ''}
              </b>
              <small>
                {f.author ? `@${f.author.username}` : 'Deleted member'} · {fmt(f.createdAt)}
                {f.page && ` · from ${f.page}`}
              </small>
            </div>
          </div>
          <p className={styles.motivation}>{f.message}</p>
        </article>
      ))}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Audit log                                                           */
/* ------------------------------------------------------------------ */

export function AuditPanel() {
  const { api, notify } = useSession();
  const first = useLoad(() => api.listAuditLog(null), [api]);
  const [extra, setExtra] = useState<{ entries: Awaited<ReturnType<typeof api.listAuditLog>>['entries']; cursor: string | null } | null>(null);
  const [loading, setLoading] = useState(false);
  const entries = [...(first.data?.entries ?? []), ...(extra?.entries ?? [])];
  const cursor = extra ? extra.cursor : first.data?.olderCursor ?? null;

  const more = async () => {
    setLoading(true);
    try {
      const page = await api.listAuditLog(cursor);
      setExtra((cur) => ({ entries: [...(cur?.entries ?? []), ...page.entries], cursor: page.olderCursor }));
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not load more.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className={styles.page} aria-label="Audit log">
      <div className={ui.card}>
        {first.loading && <Loading />}
        {first.error && <ErrorState message={first.error} onRetry={first.reload} />}
        {!first.loading && !first.error && entries.length === 0 && <EmptyState title="Nothing logged yet" text="Admin changes and moderation actions are recorded here." />}
        {entries.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">Who</th>
                  <th scope="col">Action</th>
                  <th scope="col">Item</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.id}>
                    <td data-label="When">{fmt(e.createdAt)}</td>
                    <td data-label="Who">{e.actor ? `@${e.actor.username}` : 'SQL editor / system'}</td>
                    <td data-label="Action">
                      {auditLabel(e)}
                      {auditNote(e) ? ` · “${auditNote(e)}”` : ''}
                    </td>
                    <td data-label="Item">
                      {e.targetType.replace(/_/g, ' ')}
                      {e.targetId ? ` · ${e.targetId.slice(0, 8)}` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {cursor && (
          <p style={{ textAlign: 'center', paddingTop: '1.2rem' }}>
            <button type="button" className={ui.btnGhost} onClick={more} disabled={loading}>
              {loading ? 'Loading…' : 'Load older entries'}
            </button>
          </p>
        )}
      </div>
    </section>
  );
}
