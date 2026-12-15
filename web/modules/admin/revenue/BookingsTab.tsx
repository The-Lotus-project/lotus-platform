'use client';

import Link from 'next/link';
import { useState } from 'react';
import { timeAgo } from '@/lib/lotus';
import { decideBookingRequest, listBookingRequests, listShops, setShopActive, type BookingRequest, type BookingStatus } from '@/lib/lotus/shopApi';
import Avatar from '@/components/app/Avatar';
import { useSession } from '@/components/app/SessionProvider';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import panel from '../panel.module.css';
import { errText } from './format';

/**
 * Shop & Ad requests (13 Dec update): members ask in Settings > Marketplace settings.
 * Shown in Admin > Advertisement & Promotion (moved from Revenue on 15 Dec).
 * Approving a shop request opens the member's Marketplace shop at once. Approving an ad
 * request tells the member the LOTUS team will contact them (set up the campaign as usual).
 */
export function BookingsTab() {
  const { notify } = useSession();
  const [status, setStatus] = useState<BookingStatus>('pending');
  const requests = useLoad(() => listBookingRequests({ status }), [status]);
  const shops = useLoad(() => listShops(), []);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const decide = async (r: BookingRequest, approve: boolean) => {
    setBusy(r.id);
    try {
      await decideBookingRequest(r.id, approve, notes[r.id] ?? '');
      notify(
        approve
          ? r.kind === 'shop'
            ? `${r.user.fullName}'s shop is open.`
            : `Ad booking accepted. ${r.user.fullName} was told the team will contact them.`
          : 'Request declined. The member was told.',
      );
      requests.reload();
      if (r.kind === 'shop') shops.reload();
    } catch (e) {
      notify(errText(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  const toggleShop = async (userId: string, active: boolean) => {
    setBusy(userId);
    try {
      await setShopActive(userId, active);
      shops.reload();
      notify(active ? 'Shop reopened.' : 'Shop closed. The member can no longer list new items.');
    } catch (e) {
      notify(errText(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <section className={panel.card}>
        <h2 className={panel.cardTitle}>Shop &amp; Ad requests</h2>
        <p className={ui.muted}>
          Everyone can browse and buy in the Marketplace. To sell, a member asks for a shop from Settings › Marketplace &amp; Ad booking. Ad bookings come in here too.
        </p>
        <div className={panel.toolbar} style={{ marginTop: '1.2rem' }}>
          {(['pending', 'approved', 'declined'] as BookingStatus[]).map((s) => (
            <button key={s} type="button" className={`${ui.tab} ${status === s ? ui.tabOn : ''}`} aria-pressed={status === s} onClick={() => setStatus(s)}>
              {s === 'pending' ? 'Waiting' : s === 'approved' ? 'Approved' : 'Declined'}
            </button>
          ))}
        </div>
        {requests.loading && <Loading lines={3} />}
        {requests.error && <ErrorState message={requests.error} onRetry={requests.reload} />}
        {requests.data?.length === 0 && <EmptyState title={status === 'pending' ? 'No requests are waiting.' : 'Nothing here yet.'} />}
        <div className={ui.list}>
          {requests.data?.map((r) => (
            <div key={r.id} className={ui.listRow} style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
              <Avatar user={r.user} size={40} />
              <div className={ui.listMain} style={{ minWidth: '22rem' }}>
                <b>
                  <span className={`${ui.badge} ${r.kind === 'shop' ? ui.badgeGreen : ui.badgeGrey}`}>{r.kind === 'shop' ? 'Shop' : 'Ad'}</span> {r.title}
                </b>
                <small>
                  <Link href={`/profile/${r.user.username}`}>{r.user.fullName}</Link> · {timeAgo(r.createdAt)}
                  {r.contact ? ` · ${r.contact}` : ''}
                </small>
                {r.message && <p className={ui.prose} style={{ marginTop: '0.6rem', whiteSpace: 'pre-line' }}>{r.message}</p>}
                {r.adminNote && <small>Note: {r.adminNote}</small>}
              </div>
              {r.status === 'pending' && (
                <div className={ui.stack} style={{ flex: '1 1 26rem', maxWidth: '36rem' }}>
                  <input
                    className={ui.input}
                    placeholder="Note to the member (optional)"
                    maxLength={1000}
                    value={notes[r.id] ?? ''}
                    onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))}
                    aria-label={`Note to ${r.user.fullName}`}
                  />
                  <div className={ui.row}>
                    <button type="button" className={`${ui.btn} ${ui.btnSm}`} onClick={() => decide(r, true)} disabled={busy === r.id}>
                      {r.kind === 'shop' ? 'Approve shop' : 'Accept booking'}
                    </button>
                    <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => decide(r, false)} disabled={busy === r.id}>
                      Decline
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className={panel.card}>
        <h2 className={panel.cardTitle}>Marketplace shops</h2>
        <p className={ui.muted}>Members with an approved shop. Closing a shop stops new listings; items already listed stay until you hide them.</p>
        {shops.loading && <Loading lines={2} />}
        {shops.error && <ErrorState message={shops.error} onRetry={shops.reload} />}
        {shops.data?.length === 0 && <EmptyState title="No shops yet." />}
        <div className={ui.list}>
          {shops.data?.map((s) => (
            <div key={s.user.id} className={ui.listRow}>
              <Avatar user={s.user} size={36} />
              <span className={ui.listMain}>
                <b>{s.shopName || s.user.fullName}</b>
                <small>
                  {s.user.fullName} · since {new Date(s.approvedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                  {s.active ? '' : ' · Closed'}
                </small>
              </span>
              <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => toggleShop(s.user.id, !s.active)} disabled={busy === s.user.id}>
                {s.active ? 'Close shop' : 'Reopen'}
              </button>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
