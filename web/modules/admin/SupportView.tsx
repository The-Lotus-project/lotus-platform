'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useSession } from '@/components/app/SessionProvider';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import { adminSections, type SupportRequest } from '@/lib/lotus/adminSections';
import panel from './panel.module.css';

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const FILTERS: (SupportRequest['status'] | 'all')[] = ['new', 'in_progress', 'resolved', 'all'];
const LABEL: Record<SupportRequest['status'] | 'all', string> = { new: 'New', in_progress: 'In progress', resolved: 'Resolved', all: 'All' };
const CATEGORY: Record<string, string> = { idea: 'Idea', problem: 'Problem', praise: 'Praise', other: 'Other' };

/** Support & Communication (section 12): member messages from the Feedback page (the only place for them since 15 Dec), and member-wide notices. */
export default function SupportView() {
  const { notify } = useSession();
  const [filter, setFilter] = useState<SupportRequest['status'] | 'all'>('new');
  const list = useLoad(() => adminSections.listSupport(filter), [filter]);
  const [text, setText] = useState('');
  const [link, setLink] = useState('');
  const [sending, setSending] = useState(false);

  const setStatus = async (r: SupportRequest, status: SupportRequest['status']) => {
    try {
      await adminSections.setSupportStatus(r.id, status);
      list.setData((rows) => (rows ?? []).map((x) => (x.id === r.id ? { ...x, status } : x)).filter((x) => filter === 'all' || x.status === filter));
      notify(`Marked ${LABEL[status].toLowerCase()}.`);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not change the status.', 'error');
    }
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (t.length < 3) return;
    if (!window.confirm(`Send this notice to every LOTUS member?\n\n“${t}”\n\nIt appears in their notifications straight away and cannot be taken back.`)) return;
    setSending(true);
    try {
      const n = await adminSections.broadcast(t, link.trim());
      setText('');
      setLink('');
      notify(`Notice sent to ${n.toLocaleString()} member${n === 1 ? '' : 's'}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'The notice could not be sent.', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className={panel.page}>
      <header className={panel.pageHead}>
        <div>
          <h1>Support & Communication</h1>
          <p>Messages members send from the Feedback page, notices to every member, and announcements.</p>
        </div>
      </header>

      <section className={panel.card} aria-labelledby="notice">
        <h2 id="notice" className={panel.cardTitle}>
          Send a notice to every member
        </h2>
        <form onSubmit={send}>
          <div className={panel.formRow}>
            <label htmlFor="notice-text">Notice (3 to 300 characters)</label>
            <textarea id="notice-text" className={ui.textarea} rows={2} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} placeholder="Gaura Purnima festival this Sunday. See the Vedic Calendar for timings." />
          </div>
          <div className={panel.formRow}>
            <label htmlFor="notice-link">Opens this LOTUS page when tapped (optional)</label>
            <input id="notice-link" className={ui.input} value={link} onChange={(e) => setLink(e.target.value)} placeholder="/vedic-calendar" pattern="/.*" title="A LOTUS page, starting with /" />
          </div>
          <div className={panel.formActions}>
            <button type="submit" className={`${ui.btn} ${ui.btnSm}`} disabled={sending || text.trim().length < 3}>
              {sending ? 'Sending…' : 'Send notice'}
            </button>
            <span className={ui.hint}>In-app notification (bell icon). At most 3 notices a day. Suspended accounts do not receive it.</span>
          </div>
        </form>
        <p className={ui.hint} style={{ marginTop: '1.2rem' }}>
          Announcements in the right sidebar are managed in <Link href="/admin/right-sidebar">Advertisement & Promotion</Link>.
        </p>
      </section>

      <section className={panel.card} aria-labelledby="requests">
        <h2 id="requests" className={panel.cardTitle}>
          Member feedback &amp; support requests
        </h2>
        <div className={ui.tabs} role="group" aria-label="Filter" style={{ marginBottom: '1.2rem' }}>
          {FILTERS.map((f) => (
            <button key={f} type="button" className={`${ui.tab} ${filter === f ? ui.tabOn : ''}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {LABEL[f]}
            </button>
          ))}
        </div>
        {list.loading && !list.data && <Loading lines={3} />}
        {list.error && <ErrorState message={list.error} onRetry={list.reload} />}
        {list.data && list.data.length === 0 && <EmptyState title="Nothing here" text="Messages members send from the Feedback page appear here." />}
        {list.data && list.data.length > 0 && (
          <ul className={panel.activity}>
            {list.data.map((r) => (
              <li key={r.id}>
                <span>
                  <span className={`${panel.pill} ${panel.pillGrey}`}>{CATEGORY[r.category] ?? r.category}</span>
                  {r.rating ? ` ${'★'.repeat(r.rating)}` : ''}
                  <br />
                  <span style={{ whiteSpace: 'pre-wrap' }}>{r.message}</span>
                  <br />
                  <small>
                    {r.fullName ? `${r.fullName}${r.username ? ` (@${r.username})` : ''}` : 'Deleted account'}
                    {r.page ? ` · from ${r.page}` : ''} · {when(r.createdAt)}
                  </small>
                </span>
                <span className={panel.formActions} style={{ alignItems: 'flex-start' }}>
                  {r.status !== 'in_progress' && r.status !== 'resolved' && (
                    <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => setStatus(r, 'in_progress')}>
                      In progress
                    </button>
                  )}
                  {r.status !== 'resolved' ? (
                    <button type="button" className={`${ui.btnSoft} ${ui.btnSm}`} onClick={() => setStatus(r, 'resolved')}>
                      Resolve
                    </button>
                  ) : (
                    <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => setStatus(r, 'new')}>
                      Reopen
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className={ui.hint} style={{ marginTop: '1.2rem' }}>
          Replies go to the member by email or Messenger for now: LOTUS has no ticket reply system yet.
        </p>
      </section>
    </div>
  );
}
