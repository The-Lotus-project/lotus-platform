'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { compactNumber, type Announcement, type Community, type EventItem, type MarketCategory } from '@/lib/lotus';
import { ClockIcon, GlobeIcon } from './AppIcons';
import { useSession } from './SessionProvider';
import styles from './shell.module.css';

const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', timeZone: 'Asia/Kolkata' });
const month = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { month: 'short', timeZone: 'Asia/Kolkata' }).toUpperCase();

/** Upcoming Events, Community, Marketplace and the announcement card. */
export default function RightRail() {
  const { api, notify } = useSession();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [market, setMarket] = useState<MarketCategory[]>([]);
  const [ad, setAd] = useState<Announcement | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    api.listEvents().then(setEvents).catch(() => undefined);
    api.listCommunities().then(setCommunities).catch(() => undefined);
    api.listMarketCategories().then(setMarket).catch(() => undefined);
    api.getAnnouncement().then(setAd).catch(() => undefined);
  }, [api]);

  const toggleJoin = async (c: Community) => {
    setBusy(c.id);
    try {
      await api.setCommunityMembership(c.id, !c.joined);
      setCommunities((list) =>
        list.map((x) => (x.id === c.id ? { ...x, joined: !c.joined, memberCount: x.memberCount + (c.joined ? -1 : 1) } : x)),
      );
      notify(c.joined ? `You left ${c.name}.` : `You joined ${c.name}.`);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not update membership.', 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <aside className={styles.rail} aria-label="Events, communities and marketplace">
      <section className={styles.box}>
        <div className={styles.boxHead}>
          <h3>Upcoming Events</h3>
          <Link href="/vedic-calendar">See all</Link>
        </div>
        {events.map((e) => (
          <Link key={e.id} href="/vedic-calendar" className={styles.event}>
            <span className={styles.date}>
              <b>{day(e.startsAt)}</b>
              <small>{month(e.startsAt)}</small>
            </span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={e.imageUrl} alt="" className={styles.eventImg} />
            <span className={styles.eventText}>
              <b>{e.title}</b>
              <small>{e.subtitle}</small>
              <em>
                <ClockIcon /> {e.timeLabel}
              </em>
            </span>
          </Link>
        ))}
      </section>

      <section className={styles.box}>
        <div className={styles.boxHead}>
          <h3>Community</h3>
          <Link href="/groups">See all</Link>
        </div>
        {communities.map((c) => (
          <div key={c.id} className={styles.community}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={c.imageUrl} alt="" />
            <span>
              <b>{c.name}</b>
              <small>{compactNumber(c.memberCount)} Members</small>
            </span>
            <button
              type="button"
              className={`${styles.joinBtn} ${c.joined ? styles.joined : ''}`}
              onClick={() => toggleJoin(c)}
              disabled={busy === c.id}
              aria-pressed={c.joined}
            >
              {c.joined ? 'Joined' : 'Join'}
            </button>
          </div>
        ))}
      </section>

      <section className={styles.box}>
        <div className={styles.boxHead}>
          <h3>Marketplace</h3>
          <Link href="/marketplace">See all</Link>
        </div>
        <div className={styles.market}>
          {market.map((m) => (
            <Link key={m.id} href={`/marketplace?category=${m.id}`} className={styles.marketTile}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={m.imageUrl} alt="" />
              <span>{m.name}</span>
            </Link>
          ))}
        </div>
      </section>

      {ad && (
        <section className={styles.box}>
          <div className={styles.adHead}>
            <span>
              <GlobeIcon /> Ad / Announcement
            </span>
            <Link href="/marketplace">View All</Link>
          </div>
          <Link href={ad.linkUrl} aria-label={ad.title}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={ad.imageUrl} alt={ad.title} className={styles.adImg} />
          </Link>
        </section>
      )}
    </aside>
  );
}
