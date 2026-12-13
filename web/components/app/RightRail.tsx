'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { compactNumber, type Announcement, type Community, type EventItem, type Listing } from '@/lib/lotus';
import { useAdTracking } from '@/components/ads/useAdTracking';
import { price } from '@/modules/marketplace/format';
import { CalendarIcon, ClockIcon, GlobeIcon, StoreIcon, UsersIcon } from './AppIcons';
import { useT } from './Preferences';
import { useSession } from './SessionProvider';
import styles from './shell.module.css';

const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', timeZone: 'Asia/Kolkata' });
const month = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { month: 'short', timeZone: 'Asia/Kolkata' }).toUpperCase();

/** Loads one rail section. A section that fails to load stays hidden, like an empty one. */
function useRailData<T>(load: () => Promise<T[]>) {
  const [data, setData] = useState<T[]>([]);
  useEffect(() => {
    let alive = true;
    load()
      .then((rows) => alive && setData(rows))
      .catch(() => alive && setData([]));
    return () => {
      alive = false;
    };
  }, [load]);
  return [data, setData] as const;
}

/**
 * Right sidebar: Upcoming Events, Communities, Advertisements, Announcement and Marketplace.
 * Events, Communities and Marketplace show only what an administrator pinned; Advertisements
 * only live ads. A section with nothing to show is not drawn at all, so no empty placeholders.
 * The column itself keeps its width.
 */
export default function RightRail() {
  const { api, notify } = useSession();
  const t = useT();
  const [events] = useRailData<EventItem>(useCallback(() => api.listEvents(), [api]));
  const [communities, setCommunities] = useRailData<Community>(useCallback(() => api.listCommunities(), [api]));
  const [ads] = useRailData<Announcement>(useCallback(() => api.listAds(), [api]));
  const [notice] = useRailData<Announcement>(useCallback(() => api.getAnnouncement().then((a) => (a ? [a] : [])), [api]));
  const [listings] = useRailData<Listing>(useCallback(() => api.listFeaturedListings(), [api]));
  const [busy, setBusy] = useState<string | null>(null);

  const toggleJoin = async (c: Community) => {
    setBusy(c.id);
    try {
      await api.setCommunityMembership(c.id, !c.joined);
      setCommunities((cur) => cur.map((x) => (x.id === c.id ? { ...x, joined: !c.joined, memberCount: x.memberCount + (c.joined ? -1 : 1) } : x)));
      notify(c.joined ? `You left ${c.name}.` : `You joined ${c.name}.`);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not update membership.', 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <aside className={styles.rail} aria-label={t('Events, communities, advertisements and marketplace')}>
      {events.length > 0 && (
        <section className={styles.box} aria-labelledby="rail-events">
          <div className={styles.boxHead}>
            <h2 id="rail-events">{t('Upcoming Events')}</h2>
            <Link href="/vedic-calendar">{t('See all')}</Link>
          </div>
          {events.map((e) => (
            <Link key={e.id} href={`/vedic-calendar?event=${e.id}`} className={styles.event}>
              <span className={styles.date}>
                <b>{day(e.startsAt)}</b>
                <small>{month(e.startsAt)}</small>
              </span>
              {e.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={e.imageUrl} alt="" className={styles.eventImg} />
              ) : (
                <span className={`${styles.eventImg} ${styles.eventImgEmpty}`} aria-hidden>
                  <CalendarIcon />
                </span>
              )}
              <span className={styles.eventText}>
                <b>{e.title}</b>
                <small>{e.subtitle}</small>
                {e.timeLabel && (
                  <em>
                    <ClockIcon /> {e.timeLabel}
                  </em>
                )}
              </span>
            </Link>
          ))}
        </section>
      )}

      {communities.length > 0 && (
        <section className={styles.box} aria-labelledby="rail-community">
          <div className={styles.boxHead}>
            <h2 id="rail-community">{t('Communities')}</h2>
            <Link href="/groups">{t('See all')}</Link>
          </div>
          {communities.map((c) => (
            <div key={c.id} className={styles.community}>
              {c.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.imageUrl} alt="" />
              ) : (
                <span className={styles.communityEmptyImg} aria-hidden>
                  <UsersIcon />
                </span>
              )}
              <Link href={`/groups/${c.id}`} className={styles.communityName}>
                <b>{c.name}</b>
                <small>
                  {compactNumber(c.memberCount)} {t('Members')}
                </small>
              </Link>
              <button
                type="button"
                className={`${styles.joinBtn} ${c.joined ? styles.joined : ''}`}
                onClick={() => toggleJoin(c)}
                disabled={busy === c.id}
                aria-pressed={c.joined}
                aria-label={`${c.joined ? t('Leave') : t('Join')} ${c.name}`}
              >
                {busy === c.id ? '…' : c.joined ? t('Joined') : t('Join')}
              </button>
            </div>
          ))}
        </section>
      )}

      {ads.length > 0 && (
        <section className={styles.box} aria-labelledby="rail-ads">
          <div className={styles.adHead}>
            <span id="rail-ads">
              <GlobeIcon /> {t('Advertisements')}
            </span>
          </div>
          <div className={styles.adList}>
            {ads.map((a) => (
              <TrackedAd key={a.id} item={a} />
            ))}
          </div>
        </section>
      )}

      {notice.length > 0 && (
        <section className={styles.box} aria-labelledby="rail-notice">
          <div className={styles.adHead}>
            <span id="rail-notice">
              <GlobeIcon /> {t('Announcement')}
            </span>
          </div>
          <PromoCard item={notice[0]} />
        </section>
      )}

      {listings.length > 0 && (
        <section className={styles.box} aria-labelledby="rail-market">
          <div className={styles.boxHead}>
            <h2 id="rail-market">{t('Marketplace')}</h2>
            <Link href="/marketplace">{t('See all')}</Link>
          </div>
          <div className={styles.market}>
            {listings.map((l) => (
              <Link key={l.id} href={`/marketplace/${l.id}`} className={styles.marketTile} title={l.title}>
                {l.imageUrls[0] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={l.imageUrls[0]} alt="" />
                ) : (
                  <i className={styles.marketNoImg} aria-hidden>
                    <StoreIcon />
                  </i>
                )}
                <span>
                  {l.title}
                  <small>{price(l.price, l.currency)}</small>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </aside>
  );
}

/** A right-sidebar advertisement, counted when seen or clicked (anonymous daily counts). */
function TrackedAd({ item }: { item: Announcement }) {
  const { ref, onClick } = useAdTracking<HTMLDivElement>(item.id);
  return (
    <div ref={ref} onClickCapture={onClick} className={styles.adItem}>
      <PromoCard item={item} />
    </div>
  );
}

/** One advertisement or announcement: image, title and text, linking inside LOTUS or to another website. */
function PromoCard({ item }: { item: Announcement }) {
  const body = (
    <>
      {item.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={item.imageUrl} alt="" className={styles.adImg} />
      )}
      <b className={styles.adTitle}>{item.title}</b>
      {item.body && <small className={styles.adBody}>{item.body}</small>}
    </>
  );
  if (!item.linkUrl) return <div className={styles.adCard}>{body}</div>;
  return <PromoLink href={item.linkUrl}>{body}</PromoLink>;
}

function PromoLink({ href, children }: { href: string; children: ReactNode }) {
  const external = /^https?:\/\//i.test(href);
  return external ? (
    <a href={href} target="_blank" rel="noopener noreferrer sponsored" className={styles.adCard}>
      {children}
    </a>
  ) : (
    <Link href={href} className={styles.adCard}>
      {children}
    </Link>
  );
}
