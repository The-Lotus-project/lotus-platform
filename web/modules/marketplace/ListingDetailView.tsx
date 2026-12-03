'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { timeAgo } from '@/lib/lotus';
import { ArrowLeftIcon, BookmarkIcon, ChatIcon, FlagIcon, PenIcon, PinIcon, StoreIcon, TrashIcon } from '@/components/app/AppIcons';
import ReportModal from '@/components/moderation/ReportModal';
import Avatar from '@/components/app/Avatar';
import { useSession } from '@/components/app/SessionProvider';
import { EmptyState, ErrorState, Loading, Notice } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import { price } from './format';
import ListingFormModal from './ListingFormModal';
import styles from './marketplace.module.css';

/** One listing: photos, price, details, seller, contact via Messenger, save, and seller tools. */
export default function ListingDetailView({ id }: { id: string }) {
  const { api, me, notify } = useSession();
  const router = useRouter();
  const listing = useLoad(() => api.getListing(id), [api, id]);
  const categories = useLoad(() => api.listAllMarketCategories(), [api]);
  const [photo, setPhoto] = useState(0);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState(false);
  const l = listing.data;

  if (listing.loading) return <div className={ui.card}><Loading label="Loading listing" /></div>;
  if (listing.error) return <div className={ui.card}><ErrorState message={listing.error} onRetry={listing.reload} /></div>;
  if (!l)
    return (
      <div className={ui.card}>
        <EmptyState icon={<StoreIcon />} title="Listing not found" text="It may have been sold or removed." action={{ label: 'Back to Marketplace', href: '/marketplace' }} />
      </div>
    );

  const mine = l.seller.id === me.id;
  const category = categories.data?.find((c) => c.id === l.categoryId);

  const contact = async () => {
    setBusy(true);
    try {
      const conv = await api.startConversation(l.seller.id);
      router.push(`/messenger?c=${conv}&about=${encodeURIComponent(l.title)}`);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not open Messenger.', 'error');
      setBusy(false);
    }
  };
  const toggleSave = async () => {
    try {
      await api.setListingSaved(l.id, !l.saved);
      listing.setData({ ...l, saved: !l.saved });
      notify(l.saved ? 'Removed from saved items.' : 'Saved.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not save.', 'error');
    }
  };
  const markSold = async () => {
    setBusy(true);
    try {
      const saved = await api.saveListing({ ...l, status: l.status === 'sold' ? 'active' : 'sold' });
      listing.setData(saved);
      notify(saved.status === 'sold' ? 'Marked as sold.' : 'Available again.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not update.', 'error');
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!window.confirm('Delete this listing? This cannot be undone.')) return;
    try {
      await api.deleteListing(l.id);
      notify('Listing deleted.');
      router.push('/marketplace?view=mine');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not delete.', 'error');
    }
  };

  return (
    <div className={ui.page}>
      <Link href="/marketplace" className={`${ui.btnGhost} ${ui.btnSm}`} style={{ alignSelf: 'flex-start' }}>
        <ArrowLeftIcon /> Marketplace
      </Link>
      <section className={`${ui.card} ${styles.detail}`}>
        <div className={styles.gallery}>
          {l.imageUrls.length ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={l.imageUrls[Math.min(photo, l.imageUrls.length - 1)]} alt={l.title} className={styles.galleryMain} />
          ) : (
            <span className={`${styles.galleryMain} ${styles.cardImgEmpty}`} aria-hidden>
              <StoreIcon />
            </span>
          )}
          {l.imageUrls.length > 1 && (
            <div className={styles.galleryThumbs}>
              {l.imageUrls.map((u, i) => (
                <button key={u} type="button" className={i === photo ? styles.galleryOn : ''} onClick={() => setPhoto(i)} aria-label={`Photo ${i + 1}`} aria-pressed={i === photo}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={u} alt="" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className={styles.info}>
          <div className={ui.row}>
            {category && <span className={ui.badge}>{category.name}</span>}
            <span className={`${ui.badge} ${ui.badgeGrey}`}>{l.condition}</span>
            {l.status === 'sold' && <span className={`${ui.badge} ${ui.badgeGreen}`}>Sold</span>}
            {l.status === 'hidden' && <span className={`${ui.badge} ${ui.badgeGrey}`}>Hidden</span>}
          </div>
          <h1 className={ui.title}>{l.title}</h1>
          <p className={styles.bigPrice}>{price(l.price, l.currency)}</p>
          <p className={ui.muted}>
            {l.location && (
              <>
                <PinIcon /> {l.location} ·{' '}
              </>
            )}
            Listed {timeAgo(l.createdAt)}
          </p>

          <div className={ui.row}>
            {mine ? (
              <>
                <button type="button" className={ui.btn} onClick={() => setEditing(true)} disabled={!categories.data}>
                  <PenIcon /> Edit
                </button>
                <button type="button" className={ui.btnGhost} onClick={markSold} disabled={busy}>
                  {l.status === 'sold' ? 'Mark as available' : 'Mark as sold'}
                </button>
                <button type="button" className={ui.btnDanger} onClick={remove}>
                  <TrashIcon /> Delete
                </button>
              </>
            ) : (
              <>
                <button type="button" className={ui.btn} onClick={contact} disabled={busy || l.status !== 'active'}>
                  <ChatIcon /> {busy ? 'Opening…' : 'Message seller'}
                </button>
                <button type="button" className={l.saved ? ui.btnSoft : ui.btnGhost} onClick={toggleSave} aria-pressed={l.saved}>
                  <BookmarkIcon /> {l.saved ? 'Saved' : 'Save'}
                </button>
                <button type="button" className={ui.btnGhost} onClick={() => setReporting(true)}>
                  <FlagIcon /> Report
                </button>
              </>
            )}
          </div>
          {reporting && <ReportModal targetType="listing" targetId={l.id} onClose={() => setReporting(false)} />}

          <div>
            <h2 className={ui.h3}>Description</h2>
            <p className={ui.prose} style={{ marginTop: '0.6rem' }}>
              {l.description || 'The seller has not added a description.'}
            </p>
          </div>

          <div className={styles.sellerCard}>
            <Avatar user={l.seller} size={48} />
            <div className={ui.listMain}>
              <b>{l.seller.fullName}</b>
              <small>@{l.seller.username}</small>
            </div>
            <Link href={`/profile/${l.seller.username}`} className={`${ui.btnGhost} ${ui.btnSm}`}>
              View profile
            </Link>
          </div>
          <Notice>Meet in a safe place or use a trusted courier. LOTUS never asks you for card or bank details.</Notice>
        </div>
      </section>

      {editing && categories.data && (
        <ListingFormModal
          listing={l}
          categories={categories.data}
          onClose={() => setEditing(false)}
          onSaved={(saved) => {
            setEditing(false);
            listing.setData(saved);
          }}
        />
      )}
    </div>
  );
}
