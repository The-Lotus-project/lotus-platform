'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useSession } from '@/components/app/SessionProvider';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import { getAdPerformance, getFeedAdEvery, listCampaigns, setFeedAdEvery } from '@/lib/lotus/revenueApi';
import panel from '../panel.module.css';
import { AdsPanel } from '../RightSidebarView';
import { errText } from './format';

/** Advertisement Revenue: feed ads, how often they appear, and how each ad performs. */
export function AdsTab({ canSeeCampaigns }: { canSeeCampaigns: boolean }) {
  const campaigns = useLoad(() => (canSeeCampaigns ? listCampaigns().catch(() => []) : Promise.resolve([])), [canSeeCampaigns]);
  return (
    <>
      <Frequency />
      <section className={panel.card}>
        <h2 className={panel.cardTitle}>Feed advertisements</h2>
        <p className={ui.muted}>
          Shown between posts in the main feed, labelled “Sponsored”, with a way for members to report them. The right sidebar keeps its own three advertisements under{' '}
          <Link href="/admin/right-sidebar">Advertisement &amp; Promotion</Link>.
        </p>
      </section>
      {!campaigns.loading && <AdsPanel placement="feed" campaigns={canSeeCampaigns ? (campaigns.data ?? []).filter((c) => c.status !== 'ended') : undefined} />}
      <Performance />
    </>
  );
}

function Frequency() {
  const { notify } = useSession();
  const [every, setEvery] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    getFeedAdEvery().then(setEvery);
  }, []);
  const save = async (n: number) => {
    setBusy(true);
    try {
      await setFeedAdEvery(n);
      setEvery(n);
      notify(n ? `Feed ads: at most one every ${n} posts.` : 'Feed ads are switched off.');
    } catch (e) {
      notify(errText(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className={panel.card}>
      <h2 className={panel.cardTitle}>Balance</h2>
      <div className={panel.settingRow}>
        <span>Feed advertisements</span>
        <div className={panel.toolbar}>
          <select className={ui.select} style={{ width: 'auto' }} value={every ?? 10} disabled={every === null || busy} onChange={(e) => save(Number(e.target.value))} aria-label="How often feed ads appear">
            <option value={0}>Off: no ads in the feed</option>
            {[6, 8, 10, 12, 15, 20, 30].map((n) => (
              <option key={n} value={n}>
                At most one every {n} posts{n === 10 ? ' (recommended)' : ''}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className={panel.settingRow}>
        <span>Right sidebar</span>
        <span>At most three advertisements (unchanged).</span>
      </div>
      <div className={panel.settingRow}>
        <span>Never</span>
        <span>Pop-ups, auto-playing sound, ads inside Stories, Messenger or Reels, or selling members’ personal information. Counts are anonymous: one per member per ad per day.</span>
      </div>
    </section>
  );
}

function Performance() {
  const [days, setDays] = useState(30);
  const perf = useLoad(() => getAdPerformance(days), [days]);
  const rows = perf.data ?? [];
  return (
    <section className={panel.card}>
      <div className={ui.spread}>
        <h2 className={panel.cardTitle}>Performance</h2>
        <select className={ui.select} style={{ width: 'auto' }} value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Period">
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
          <option value={365}>Last 12 months</option>
        </select>
      </div>
      {perf.loading && <Loading lines={3} />}
      {perf.error && <ErrorState message={perf.error} onRetry={perf.reload} />}
      {!perf.loading && !perf.error && rows.length === 0 && <EmptyState title="No advertisements yet" text="Views and clicks appear here once advertisements are published." />}
      {rows.length > 0 && (
        <div className={panel.tableWrap}>
          <table className={panel.table}>
            <thead>
              <tr>
                <th>Advertisement</th>
                <th>Where</th>
                <th className={panel.num}>Members who saw it</th>
                <th className={panel.num}>Members who clicked</th>
                <th className={panel.num}>Click rate</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.adId}>
                  <td>
                    <b>{r.title}</b>
                    <small className={panel.rowNote}>{[r.advertiserName, r.campaignName, r.active ? 'Published' : 'Unpublished'].filter(Boolean).join(' · ')}</small>
                  </td>
                  <td>{r.placement === 'feed' ? 'Feed' : 'Right sidebar'}</td>
                  <td className={panel.num}>{r.impressions.toLocaleString('en-IN')}</td>
                  <td className={panel.num}>{r.clicks.toLocaleString('en-IN')}</td>
                  <td className={panel.num}>{r.impressions ? `${((r.clicks / r.impressions) * 100).toFixed(1)}%` : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className={ui.hint}>Daily unique members, counted once half the ad has been on screen for a second. No names or accounts are stored with these counts.</p>
    </section>
  );
}
