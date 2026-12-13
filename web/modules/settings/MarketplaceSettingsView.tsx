'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { Listing, MarketCategory } from '@/lib/lotus';
import { deleteMarketCategory, getMyShop } from '@/lib/lotus/shopApi';
import { PlusIcon, StoreIcon, TrashIcon } from '@/components/app/AppIcons';
import { useT } from '@/components/app/Preferences';
import { useSession } from '@/components/app/SessionProvider';
import { EmptyState, ErrorState, Loading, Notice, PageHeader } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import CategoryModal from '@/modules/marketplace/CategoryModal';
import ListingFormModal from '@/modules/marketplace/ListingFormModal';
import { price } from '@/modules/marketplace/format';
import { SectionHead } from './SettingsView';
import styles from './settings.module.css';

/**
 * Marketplace settings: everything you have in the Marketplace, in one place.
 * Your shop status, the categories you added (add or remove), and your listings (edit,
 * mark sold, hide or delete). Selling needs a shop approved by the LOTUS team.
 */
export default function MarketplaceSettingsView() {
  const t = useT();
  const { api, me, notify, creator } = useSession();
  const shop = useLoad(() => getMyShop(), []);
  const categories = useLoad(() => api.listAllMarketCategories(), [api]);
  const listings = useLoad(() => api.listListings({ sellerId: me.id }), [api, me.id]);
  const [addingCategory, setAddingCategory] = useState(false);
  const [editing, setEditing] = useState<Listing | 'new' | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const canSell = Boolean(shop.data?.canSell);
  const lotusAdmin = Boolean(creator?.isAdmin);
  const myCategories = (categories.data ?? []).filter((c) => lotusAdmin || c.createdBy === me.id);

  const removeCategory = async (c: MarketCategory) => {
    if (!window.confirm(`Remove the category “${c.name}”? Your items in it stay for sale, without a category.`)) return;
    setBusy(c.id);
    try {
      await deleteMarketCategory(c.id);
      categories.setData((cur) => cur?.filter((x) => x.id !== c.id) ?? cur);
      notify(`Category “${c.name}” removed.`);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not remove the category.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const setStatus = async (l: Listing, status: Listing['status']) => {
    setBusy(l.id);
    try {
      const next = await api.saveListing({ ...l, status });
      listings.setData((cur) => cur?.map((x) => (x.id === l.id ? next : x)) ?? cur);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not update the item.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const remove = async (l: Listing) => {
    if (!window.confirm(`Delete “${l.title}”?`)) return;
    setBusy(l.id);
    try {
      await api.deleteListing(l.id);
      listings.setData((cur) => cur?.filter((x) => x.id !== l.id) ?? cur);
      notify('Item deleted.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not delete the item.', 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={ui.page}>
      <Link href="/settings" className={styles.back}>
        ← {t('Settings')}
      </Link>
      <PageHeader eyebrow="Settings" title="Marketplace settings" subtitle="Manage your shop, your categories and the items you sell." />

      <section className={ui.card} aria-labelledby="s-shop">
        <SectionHead id="s-shop" icon={<StoreIcon />} title="My shop" text="Anyone can browse and buy. Selling needs a shop approved by the LOTUS team." />
        {shop.loading && <Loading lines={1} />}
        {shop.error && <ErrorState message={shop.error} onRetry={shop.reload} />}
        {shop.data &&
          (canSell ? (
            <Notice tone="ok">
              {lotusAdmin && !shop.data.hasShop
                ? 'You are a LOTUS administrator, so you can sell and manage every category.'
                : shop.data.shopName
                  ? `Your shop “${shop.data.shopName}” is open.`
                  : 'Your shop is open.'}
            </Notice>
          ) : shop.data.hasShop ? (
            <Notice tone="error">The LOTUS team has closed your shop for now. Contact them through Marketplace &amp; Ad booking.</Notice>
          ) : (
            <div className={ui.stack}>
              <p className={ui.muted}>You do not have a shop yet.</p>
              <div className={ui.row}>
                <Link href="/settings/bookings" className={ui.btn}>
                  Ask to open a shop
                </Link>
              </div>
            </div>
          ))}
      </section>

      {canSell && (
        <section className={ui.card} aria-labelledby="s-cats">
          <div className={styles.sectionHeadRow}>
            <h2 id="s-cats" className={ui.h2}>
              {lotusAdmin ? 'Categories' : 'My categories'}
            </h2>
            <button type="button" className={`${ui.btn} ${ui.btnSm}`} onClick={() => setAddingCategory(true)}>
              <PlusIcon /> Add category
            </button>
          </div>
          <p className={ui.hint}>Add the categories your items belong to. You can remove the ones you added; items in them stay for sale.</p>
          {categories.loading && <Loading lines={2} />}
          {categories.error && <ErrorState message={categories.error} onRetry={categories.reload} />}
          {categories.data && myCategories.length === 0 && <EmptyState title="You have not added a category yet." />}
          <div className={ui.list}>
            {myCategories.map((c) => (
              <div key={c.id} className={ui.listRow}>
                <span className={ui.listMain}>
                  <b>{c.name}</b>
                </span>
                <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => removeCategory(c)} disabled={busy === c.id} aria-label={`Remove ${c.name}`}>
                  <TrashIcon /> Remove
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className={ui.card} aria-labelledby="s-items">
        <div className={styles.sectionHeadRow}>
          <h2 id="s-items" className={ui.h2}>
            My items
          </h2>
          {canSell && (
            <button type="button" className={`${ui.btn} ${ui.btnSm}`} onClick={() => setEditing('new')} disabled={!categories.data}>
              <PlusIcon /> Sell an item
            </button>
          )}
        </div>
        {listings.loading && <Loading lines={2} />}
        {listings.error && <ErrorState message={listings.error} onRetry={listings.reload} />}
        {listings.data?.length === 0 && <EmptyState title="You have not listed anything yet." />}
        <div className={ui.list}>
          {listings.data?.map((l) => (
            <div key={l.id} className={ui.listRow}>
              <Link href={`/marketplace/${l.id}`} className={ui.listMain}>
                <b>{l.title}</b>
                <small>
                  {price(l.price, l.currency)} · {l.status === 'active' ? 'For sale' : l.status === 'sold' ? 'Sold' : 'Hidden'}
                </small>
              </Link>
              <div className={ui.row}>
                <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => setEditing(l)} disabled={busy === l.id}>
                  Edit
                </button>
                {l.status === 'active' ? (
                  <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => setStatus(l, 'sold')} disabled={busy === l.id}>
                    Mark sold
                  </button>
                ) : (
                  <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => setStatus(l, 'active')} disabled={busy === l.id || !canSell}>
                    Put back on sale
                  </button>
                )}
                <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => remove(l)} disabled={busy === l.id} aria-label={`Delete ${l.title}`}>
                  <TrashIcon />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {addingCategory && (
        <CategoryModal
          onClose={() => setAddingCategory(false)}
          onSaved={(c) => {
            categories.setData((cur) => [...(cur ?? []), c]);
            setAddingCategory(false);
            notify(`Category “${c.name}” added.`);
          }}
        />
      )}
      {editing && categories.data && (
        <ListingFormModal
          categories={categories.data}
          listing={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={(l) => {
            setEditing(null);
            listings.setData((cur) => (editing === 'new' ? [l, ...(cur ?? [])] : (cur?.map((x) => (x.id === l.id ? l : x)) ?? cur)));
            notify(editing === 'new' ? 'Your item is listed.' : 'Item updated.');
          }}
        />
      )}
    </div>
  );
}
