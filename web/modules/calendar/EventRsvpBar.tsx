'use client';

import { useState } from 'react';
import type { EventRsvp, RsvpStatus } from '@/lib/lotus';
import { useSession } from '@/components/app/SessionProvider';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';

/** Going / Interested for one event. One RSVP per member, counted in the database. */
export default function EventRsvpBar({ eventId, startsAt }: { eventId: string; startsAt: string }) {
  const { api, notify } = useSession();
  const rsvp = useLoad(() => api.getEventRsvp(eventId), [api, eventId]);
  const [busy, setBusy] = useState(false);
  // Events that ended more than a day ago only show the counts.
  const [past] = useState(() => new Date(startsAt).getTime() < Date.now() - 864e5);

  const choose = async (status: RsvpStatus) => {
    if (!rsvp.data) return;
    const next = rsvp.data.mine === status ? null : status;
    setBusy(true);
    try {
      rsvp.setData(await api.setEventRsvp(eventId, next));
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not save your RSVP.', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (rsvp.loading) return <p className={ui.muted}>Loading RSVPs…</p>;
  if (rsvp.error)
    return (
      <p className={ui.muted} role="alert">
        {rsvp.error}{' '}
        <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={rsvp.reload}>
          Try again
        </button>
      </p>
    );
  const r = rsvp.data as EventRsvp;
  const summary = `${r.going} going · ${r.interested} interested`;
  if (past) return <p className={ui.muted}>{summary}</p>;
  return (
    <div className={ui.row} role="group" aria-label="Your RSVP">
      <button type="button" className={r.mine === 'going' ? ui.btn : ui.btnGhost} aria-pressed={r.mine === 'going'} onClick={() => choose('going')} disabled={busy}>
        Going
      </button>
      <button
        type="button"
        className={r.mine === 'interested' ? ui.btn : ui.btnGhost}
        aria-pressed={r.mine === 'interested'}
        onClick={() => choose('interested')}
        disabled={busy}
      >
        Interested
      </button>
      <span className={ui.muted}>{summary}</span>
    </div>
  );
}
