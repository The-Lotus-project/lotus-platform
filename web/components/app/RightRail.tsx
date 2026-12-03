'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { compactNumber, type Announcement, type Community, type EventItem, type MarketCategory } from '@/lib/lotus';
import { CalendarIcon, ClockIcon, GlobeIcon, StoreIcon, UsersIcon } from './AppIcons';
import { useSession } from './SessionProvider';
import styles from './shell.module.css';

const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', timeZone: 'Asia/Kolkata' });
const month = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { month: 'short', timeZone: 'Asia/Kolkata' }).toUpperCase();

type Slot<T> = { data: T; loading: boolean; error: string | null };
const initial = <T,>(data: T): Slot<T> => ({ data, loading: true, error: null });

/** Loads one rail panel and keeps loading / error state, with a retry. */
function useSlot<T>(load: () => Promise<T>, empty: T) {
  const [slot, setSlot] = useState<Slot<T>>(() => initial(empty));
  const run = useCallback(() => {
    setSlot((s) => ({ ...s, loading: true, error: null }));
    load()
      .then((data) => setSlot({ data, loading: false, error: null }))
      .catch((e) => setSlot({ data: empty, loading: false, error: e instanceof Error ? e.message : 'Could not load.' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);
  useEffect(run, [run]);
  return [slot, setSlot, run] as const;
}

/**
 * Upcoming Events, Communities, Ad / Announcement and Marketplace, in that order.
 * All four panels are reserved slots: they always render at their designed size,
 * with a loading, error or empty state when there is nothing to show.
 */
export default function RightRail() {
  const { api, notify } = useSession();
  const loadEvents = useCallback(() => api.listEvents(), [api]);
  const loadCommunities = useCallback(() => api.listCommunities(), [api]);
  const loadMarket = useCallback(() => api.listMarketCategories(), [api]);
  const loadAd = useCallback(() => api.getAnnouncement(), [api]);
  const [events, , retryEvents] = useSlot<EventItem[]>(loadEvents, []);
  const [communities, setCommunities, retryCommunities] = useSlot<Community[]>(loadCommunities, []);
  const [market, , retryMarket] = useSlot<MarketCategory[]>(loadMarket, []);
  const [ad, , retryAd] = useSlot<Announcement | null>(loadAd, null);
  const [busy, setBusy] = useState<string | null>(null);

  const toggleJoin = async (c: Community) => {
    setBusy(c.id);
    try {
      await api.setCommunityMembership(c.id, !c.joined);
      setCommunities((s) => ({
        ...s,
        data: s.data.map((x) => (x.id === c.id ? { ...x, joined: !c.joined, memberCount: x.memberCount + (c.joined ? -1 : 1) } : x)),
      }));
      notify(c.joined ? `You left ${c.name}.` : `You joined ${c.name}.`);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not update membership.', 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <aside className={styles.rail} aria-label="Events, communities, announcements and marketplace">
      <section className={`${styles.box} ${styles.slotEvents}`} aria-labelledby="rail-events">
        <div className={styles.boxHead}>
          <h2 id="rail-events">Upcoming Events</h2>
          <Link href="/vedic-calendar">See all</Link>
        </div>
        <SlotBody
          slot={events}
          retry={retryEvents}
          rows={3}
          empty={<EmptySlot icon={<CalendarIcon />} text="No upcoming events yet." link={{ href: '/vedic-calendar', label: 'Open Vedic Calendar' }} />}
          isEmpty={events.data.length === 0}
        >
          {events.data.map((e) => (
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
        </SlotBody>
      </section>

      <section className={`${styles.box} ${styles.slotCommunity}`} aria-labelledby="rail-community">
        <div className={styles.boxHead}>
          <h2 id="rail-community">Communities</h2>
          <Link href="/groups">See all</Link>
        </div>
        <SlotBody
          slot={communities}
          retry={retryCommunities}
          rows={4}
          empty={<EmptySlot icon={<UsersIcon />} text="No communities to join yet." link={{ href: '/groups', label: 'Explore communities' }} />}
          isEmpty={communities.data.length === 0}
        >
          {communities.data.map((c) => (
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
                <small>{compactNumber(c.memberCount)} Members</small>
              </Link>
              <button
                type="button"
                className={`${styles.joinBtn} ${c.joined ? styles.joined : ''}`}
                onClick={() => toggleJoin(c)}
                disabled={busy === c.id}
                aria-pressed={c.joined}
                aria-label={`${c.joined ? 'Leave' : 'Join'} ${c.name}`}
              >
                {busy === c.id ? '…' : c.joined ? 'Joined' : 'Join'}
              </button>
            </div>
          ))}
        </SlotBody>
      </section>

      <section className={`${styles.box} ${styles.slotAd}`} aria-labelledby="rail-ad">
        <div className={styles.adHead}>
          <span id="rail-ad">
            <GlobeIcon /> Ad / Announcement
          </span>
          {ad.data && <AnnouncementLink href={ad.data.linkUrl}>View All</AnnouncementLink>}
        </div>
        <SlotBody
          slot={ad}
          retry={retryAd}
          rows={1}
          isEmpty={!ad.data}
          empty={
            <div className={styles.adEmpty}>
              <b>LOTUS</b>
              <span>Connect · Learn · Practice · Grow</span>
              <small>No announcement right now.</small>
            </div>
          }
        >
          {ad.data && (
            <AnnouncementLink href={ad.data.linkUrl} label={ad.data.title}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={ad.data.imageUrl} alt={ad.data.title} className={styles.adImg} />
            </AnnouncementLink>
          )}
        </SlotBody>
      </section>

      <section className={`${styles.box} ${styles.slotMarket}`} aria-labelledby="rail-market">
        <div className={styles.boxHead}>
          <h2 id="rail-market">Marketplace</h2>
          <Link href="/marketplace">See all</Link>
        </div>
        <SlotBody
          slot={market}
          retry={retryMarket}
          rows={2}
          empty={<EmptySlot icon={<StoreIcon />} text="No marketplace categories yet." link={{ href: '/marketplace', label: 'Open Marketplace' }} />}
          isEmpty={market.data.length === 0}
        >
          <div className={styles.market}>
            {market.data.map((m) => (
              <Link key={m.id} href={`/marketplace?category=${m.id}`} className={styles.marketTile}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={m.imageUrl} alt="" />
                <span>{m.name}</span>
              </Link>
            ))}
          </div>
        </SlotBody>
      </section>
    </aside>
  );
}

/** Announcements can point inside LOTUS or to another website (opened in a new tab). */
function AnnouncementLink({ href, label, children }: { href: string; label?: string; children: ReactNode }) {
  const external = /^https?:\/\//i.test(href);
  return external ? (
    <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label}>
      {children}
    </a>
  ) : (
    <Link href={href || '/feed'} aria-label={label}>
      {children}
    </Link>
  );
}

function SlotBody<T>({
  slot,
  retry,
  rows,
  isEmpty,
  empty,
  children,
}: {
  slot: Slot<T>;
  retry: () => void;
  rows: number;
  isEmpty: boolean;
  empty: ReactNode;
  children: ReactNode;
}) {
  if (slot.loading)
    return (
      <div className={styles.slotSkeleton} aria-busy="true" aria-label="Loading">
        {Array.from({ length: rows }, (_, i) => (
          <span key={i} />
        ))}
      </div>
    );
  if (slot.error)
    return (
      <div className={styles.slotEmpty} role="alert">
        <p>{slot.error}</p>
        <button type="button" className={styles.slotLink} onClick={retry}>
          Try again
        </button>
      </div>
    );
  return <>{isEmpty ? empty : children}</>;
}

function EmptySlot({ icon, text, link }: { icon: ReactNode; text: string; link: { href: string; label: string } }) {
  return (
    <div className={styles.slotEmpty}>
      <span className={styles.slotIcon} aria-hidden>
        {icon}
      </span>
      <p>{text}</p>
      <Link href={link.href} className={styles.slotLink}>
        {link.label}
      </Link>
    </div>
  );
}
