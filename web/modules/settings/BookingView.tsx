'use client';

import Link from 'next/link';
import { useState } from 'react';
import { timeAgo } from '@/lib/lotus';
import { listBookingRequests, sendBookingRequest, withdrawBookingRequest, type BookingKind, type BookingRequest } from '@/lib/lotus/shopApi';
import { MegaphoneIcon, StoreIcon } from '@/components/app/AppIcons';
import { useT } from '@/components/app/Preferences';
import { useSession } from '@/components/app/SessionProvider';
import { EmptyState, ErrorState, Loading, Notice, PageHeader } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import { SectionHead } from './SettingsView';
import styles from './settings.module.css';

const STATUS: Record<BookingRequest['status'], string> = { pending: 'Waiting for the LOTUS team', approved: 'Approved', declined: 'Not approved' };

/**
 * Marketplace & Ad booking: how members reach the LOTUS team to open a Marketplace shop
 * or book an advertisement. A LOTUS admin answers in Admin > Revenue.
 */
export default function BookingView() {
  const t = useT();
  const { notify } = useSession();
  const mine = useLoad(() => listBookingRequests({ mine: true }), []);
  const [kind, setKind] = useState<BookingKind>('shop');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    setSending(true);
    setError(null);
    try {
      await sendBookingRequest({ kind, title, message, contact });
      notify(kind === 'shop' ? 'Shop request sent. The LOTUS team will review it.' : 'Ad booking request sent. The LOTUS team will contact you.');
      setTitle('');
      setMessage('');
      mine.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send your request.');
    } finally {
      setSending(false);
    }
  };

  const withdraw = async (r: BookingRequest) => {
    try {
      await withdrawBookingRequest(r.id);
      mine.reload();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not withdraw.', 'error');
    }
  };

  return (
    <div className={ui.page}>
      <Link href="/settings" className={styles.back}>
        ← {t('Settings')}
      </Link>
      <PageHeader eyebrow="Settings" title="Marketplace & Ad booking" subtitle="Ask the LOTUS team to open your Marketplace shop or to book an advertisement." />

      <section className={ui.card} aria-labelledby="s-book">
        <SectionHead
          id="s-book"
          icon={kind === 'shop' ? <StoreIcon /> : <MegaphoneIcon />}
          title="Send a request"
          text="Everyone can browse and buy in the Marketplace. To sell, your shop must first be approved by the LOTUS team, the same way ads are booked."
        />
        <div className={ui.stack}>
          <div className={ui.tabs} role="tablist" aria-label="What would you like to book?">
            {(
              [
                ['shop', 'Open a Marketplace shop'],
                ['ad', 'Book an advertisement'],
              ] as [BookingKind, string][]
            ).map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={kind === k} className={`${ui.tab} ${kind === k ? ui.tabOn : ''}`} onClick={() => setKind(k)}>
                {label}
              </button>
            ))}
          </div>
          <label className={ui.field}>
            <span className={ui.label}>{kind === 'shop' ? 'Shop name' : 'What would you like to advertise?'}</span>
            <input className={ui.input} value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} placeholder={kind === 'shop' ? 'e.g. Tulasi Crafts' : 'e.g. Festival in Mayapur'} />
          </label>
          <label className={ui.field}>
            <span className={ui.label}>{kind === 'shop' ? 'What will you sell?' : 'Details (dates, where on LOTUS, budget)'}</span>
            <textarea className={ui.textarea} value={message} maxLength={2000} onChange={(e) => setMessage(e.target.value)} />
          </label>
          <label className={ui.field}>
            <span className={ui.label}>How can the LOTUS team reach you? (optional)</span>
            <input className={ui.input} value={contact} maxLength={200} onChange={(e) => setContact(e.target.value)} placeholder="Phone or email" />
            <span className={ui.hint}>The team can also reply through your LOTUS notifications.</span>
          </label>
          {error && <Notice tone="error">{error}</Notice>}
          <div className={ui.row}>
            <button type="button" className={ui.btn} onClick={send} disabled={sending || title.trim().length < 2}>
              {sending ? 'Sending…' : 'Send to the LOTUS team'}
            </button>
          </div>
        </div>
      </section>

      <section className={ui.card} aria-labelledby="s-my-bookings">
        <h2 id="s-my-bookings" className={ui.h2}>
          Your requests
        </h2>
        {mine.loading && <Loading lines={2} />}
        {mine.error && <ErrorState message={mine.error} onRetry={mine.reload} />}
        {mine.data?.length === 0 && <EmptyState title="You have not sent a request yet." />}
        <div className={ui.list}>
          {mine.data?.map((r) => (
            <div key={r.id} className={ui.listRow}>
              <span className={ui.listMain}>
                <b>
                  {r.kind === 'shop' ? 'Shop' : 'Ad'}: {r.title}
                </b>
                <small>
                  Sent {timeAgo(r.createdAt)} · {STATUS[r.status]}
                  {r.adminNote ? ` · “${r.adminNote}”` : ''}
                </small>
              </span>
              {r.status === 'pending' ? (
                <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => withdraw(r)}>
                  Withdraw
                </button>
              ) : r.kind === 'shop' && r.status === 'approved' ? (
                <Link href="/settings/marketplace" className={`${ui.btn} ${ui.btnSm}`}>
                  Open my shop
                </Link>
              ) : null}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
