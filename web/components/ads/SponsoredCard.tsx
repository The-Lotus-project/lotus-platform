'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { FlagIcon } from '@/components/app/AppIcons';
import ReportModal from '@/components/moderation/ReportModal';
import type { FeedAd } from '@/lib/lotus/revenueApi';
import styles from './ads.module.css';
import { useAdTracking } from './useAdTracking';

/** A feed advertisement: clearly labelled "Sponsored", with a way to report it. */
export default function SponsoredCard({ ad }: { ad: FeedAd }) {
  const { ref, onClick } = useAdTracking<HTMLElement>(ad.id);
  const [reporting, setReporting] = useState(false);
  const body = (
    <>
      {ad.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={ad.imageUrl} alt="" className={styles.img} loading="lazy" />
      )}
      <span className={styles.text}>
        <b>{ad.title}</b>
        {ad.body && <small>{ad.body}</small>}
      </span>
    </>
  );
  return (
    <article ref={ref} className={styles.card} aria-label={`Sponsored: ${ad.title}`}>
      <header className={styles.head}>
        <span className={styles.label}>Sponsored</span>
        <button type="button" className={styles.report} onClick={() => setReporting(true)} aria-label="Report this advertisement" title="Report this advertisement">
          <FlagIcon />
        </button>
      </header>
      {ad.linkUrl ? <AdLink href={ad.linkUrl} onClick={onClick}>{body}</AdLink> : <div className={styles.body}>{body}</div>}
      {reporting && <ReportModal targetType="ad" targetId={ad.id} onClose={() => setReporting(false)} />}
    </article>
  );
}

function AdLink({ href, onClick, children }: { href: string; onClick: () => void; children: ReactNode }) {
  return /^https?:\/\//i.test(href) ? (
    <a href={href} target="_blank" rel="noopener noreferrer sponsored" className={styles.body} onClick={onClick}>
      {children}
    </a>
  ) : (
    <Link href={href} className={styles.body} onClick={onClick}>
      {children}
    </Link>
  );
}
