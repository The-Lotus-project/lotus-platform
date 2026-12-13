'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { Listing, ListingSort } from '@/lib/lotus';
import { BookmarkIcon, GearIcon, PlusIcon, SearchIcon, StoreIcon } from '@/components/app/AppIcons';
import { getMyShop } from '@/lib/lotus/shopApi';
import Avatar from '@/components/app/Avatar';
import { useSession } from '@/components/app/SessionProvider';
import { EmptyState, ErrorState, Loading, PageHeader } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import { price } from './format';
import CategoryModal from './CategoryModal';
import ListingFormModal from './ListingFormModal';
import styles from './marketplace.module.css';

type View = 'browse' | 'saved' | 'mine';

/** Marketplace: categories, search, sort, saved items and the member's own listings. */
export default function MarketplaceView() {
  const { api, me, notify, creator } = useSession();
  const [addingCategory, setAddingCategory] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const category = params.get('category');
  const view = (['browse', 'saved', 'mine'].includes(params.get('view') ?? '') ? params.get('view') : 'browse') as View;
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<ListingSort>('newest');
  const [selling, setSelling] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setSearch(query), 300);
    return () => clearTimeout(t);
  }, [query]);

  const categories = useLoad(() => api.listAllMarketCategories(), [api]);
  // Selling needs a shop approved by the LOTUS team (13 Dec update); browsing and buying are open to all.
  const shop = useLoad(() => getMyShop(), []);
  const canSell = Boolean(shop.data?.canSell);
  const sell = () => (canSell ? setSelling(true) : router.push('/settings/bookings'));
  const listings = useLoad(
    () =>
      api.listListings({
        categoryId: category,
        search,
        sort,
        sellerId: view === 'mine' ? me.id : undefined,
        savedOnly: view === 'saved',
      }),
    [api, category, search, sort, view, me.id],
  );

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    router.replace(`${pathname}${next.toString() ? `?${next}` : ''}`, { scroll: false });
  };

  const toggleSave = async (l: Listing) => {
    try {
      await api.setListingSaved(l.id, !l.saved);
      listings.setData((cur) =>
        view === 'saved' && l.saved ? (cur?.filter((x) => x.id !== l.id) ?? cur) : (cur?.map((x) => (x.id === l.id ? { ...x, saved: !l.saved } : x)) ?? cur),
      );
      notify(l.saved ? 'Removed from saved items.' : 'Saved. Find it under Saved.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not save.', 'error');
    }
  };

  const catName = categories.data?.find((c) => c.id === category)?.name;

  return (
    <div className={ui.page}>
      <PageHeader
        eyebrow="Marketplace"
        title={catName ?? 'Marketplace'}
        subtitle="Malas, books, deity items, clothes and more from devotees in the community."
        actions={
          <div className={ui.row}>
            <Link href="/settings/marketplace" className={ui.btnGhost} aria-label="Marketplace settings" title="Marketplace settings">
              <GearIcon /> Marketplace settings
            </Link>
            {shop.data &&
              (canSell ? (
                <button type="button" className={ui.btn} onClick={sell} disabled={!categories.data}>
                  <PlusIcon /> Sell an item
                </button>
              ) : (
                <Link href="/settings/bookings" className={ui.btn}>
                  <StoreIcon /> Open a shop
                </Link>
              ))}
          </div>
        }
      />

      <section className={ui.card}>
        <div className={ui.tabs} role="tablist" aria-label="Marketplace views">
          {(
            [
              ['browse', 'Browse'],
              ['saved', 'Saved'],
              ['mine', 'My listings'],
            ] as [View, string][]
          ).map(([v, label]) => (
            <button key={v} type="button" role="tab" aria-selected={view === v} className={`${ui.tab} ${view === v ? ui.tabOn : ''}`} onClick={() => setParam('view', v === 'browse' ? null : v)}>
              {v === 'saved' && <BookmarkIcon />} {label}
            </button>
          ))}
        </div>

        <div className={styles.filters}>
          <label className={styles.search}>
            <SearchIcon aria-hidden />
            <input type="search" placeholder="Search listings" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search listings" />
          </label>
          <label className={styles.sort}>
            <span className={ui.hint}>Sort</span>
            <select className={ui.select} value={sort} onChange={(e) => setSort(e.target.value as ListingSort)}>
              <option value="newest">Newest first</option>
              <option value="price_asc">Price: low to high</option>
              <option value="price_desc">Price: high to low</option>
            </select>
          </label>
        </div>

        <div className={`${ui.tabs} ${styles.cats}`} aria-label="Categories">
          <button type="button" className={`${ui.tab} ${!category ? ui.tabOn : ''}`} onClick={() => setParam('category', null)} aria-pressed={!category}>
            All categories
          </button>
          {categories.data?.map((c) => (
            <button key={c.id} type="button" className={`${ui.tab} ${category === c.id ? ui.tabOn : ''}`} onClick={() => setParam('category', c.id)} aria-pressed={category === c.id}>
              {c.name}
            </button>
          ))}
          {(creator?.isAdmin || canSell) && (
            <button type="button" className={`${ui.tab} ${styles.addCat}`} onClick={() => setAddingCategory(true)} aria-label="Add a category" title="Add a category">
              <PlusIcon />
            </button>
          )}
        </div>
        {categories.error && <p className={ui.error}>{categories.error}</p>}

        {listings.loading && <Loading label="Loading listings" />}
        {listings.error && <ErrorState message={listings.error} onRetry={listings.reload} />}
        {!listings.loading && !listings.error && listings.data?.length === 0 && (
          <EmptyState
            icon={view === 'saved' ? <BookmarkIcon /> : <StoreIcon />}
            title={
              view === 'saved'
                ? 'No saved items yet'
                : view === 'mine'
                  ? 'You have not listed anything yet'
                  : search
                    ? `Nothing matches “${search}”`
                    : 'No items for sale here yet'
            }
            text={
              view === 'saved'
                ? 'Tap the bookmark on any item to keep it here.'
                : canSell
                  ? 'List something you would like to pass on to another devotee.'
                  : 'To sell here, ask the LOTUS team to open your shop.'
            }
            action={
              view === 'saved'
                ? { label: 'Browse the marketplace', onClick: () => setParam('view', null) }
                : { label: canSell ? 'Sell an item' : 'Open a shop', onClick: sell }
            }
          />
        )}
        {!listings.loading && listings.data && listings.data.length > 0 && (
          <div className={styles.grid}>
            {listings.data.map((l) => (
              <article key={l.id} className={styles.card}>
                <Link href={`/marketplace/${l.id}`} className={styles.cardLink}>
                  <span className={styles.cardImgWrap}>
                    {l.imageUrls[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={l.imageUrls[0]} alt="" className={styles.cardImg} />
                    ) : (
                      <span className={`${styles.cardImg} ${styles.cardImgEmpty}`} aria-hidden>
                        <StoreIcon />
                      </span>
                    )}
                    {l.status !== 'active' && <span className={styles.status}>{l.status === 'sold' ? 'Sold' : 'Hidden'}</span>}
                  </span>
                  <b className={styles.price}>{price(l.price, l.currency)}</b>
                  <span className={styles.cardTitle}>{l.title}</span>
                  <small className={ui.muted}>{[l.condition, l.location].filter(Boolean).join(' · ')}</small>
                </Link>
                <div className={styles.cardFoot}>
                  <Avatar user={l.seller} size={26} />
                  <small className={styles.seller}>{l.seller.fullName}</small>
                  <button type="button" className={`${ui.iconBtn} ${l.saved ? styles.savedOn : ''}`} onClick={() => toggleSave(l)} aria-pressed={l.saved} aria-label={l.saved ? `Remove ${l.title} from saved` : `Save ${l.title}`}>
                    <BookmarkIcon />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {addingCategory && (
        <CategoryModal
          onClose={() => setAddingCategory(false)}
          onSaved={(c) => {
            categories.setData((cur) => [...(cur ?? []), c]);
            setAddingCategory(false);
            notify(`Category “${c.name}” added.`);
            setParam('category', c.id);
          }}
        />
      )}

      {selling && categories.data && (
        <ListingFormModal
          categories={categories.data}
          onClose={() => setSelling(false)}
          onSaved={(l) => {
            setSelling(false);
            router.push(`/marketplace/${l.id}`);
          }}
        />
      )}
    </div>
  );
}
