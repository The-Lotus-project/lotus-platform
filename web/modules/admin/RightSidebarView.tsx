'use client';

import { useEffect, useMemo, useState } from 'react';
import { GlobeIcon } from '@/components/app/AppIcons';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import shell from '@/components/app/shell.module.css';
import ImageField from '@/components/ui/ImageField';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import type { AnnouncementInput, AnnouncementRecord, FeaturedKind } from '@/lib/lotus';
import { getFinanceAccess, listCampaigns } from '@/lib/lotus/revenueApi';
import { price } from '@/modules/marketplace/format';
import { AnnouncementsPanel, fromLocal, liveState, toLocal } from './AdminPanels';
import panel from './panel.module.css';
import { AdsTab } from './revenue/AdsTab';
import { BookingsTab } from './revenue/BookingsTab';

const MAX_ADS = { right_rail: 3, feed: 10 } as const;
type Placement = keyof typeof MAX_ADS;

type Tab = 'ads' | 'feed' | 'announcements' | 'requests' | FeaturedKind;
const TABS: { id: Tab; label: string; text: string }[] = [
  { id: 'ads', label: 'Right sidebar ads', text: 'Up to three advertisements. Only published ones appear in the right sidebar; with none published, the section is not shown.' },
  { id: 'feed', label: 'Feed ads', text: 'Advertisements between posts in the main feed: how often they appear, the ads themselves and how each one performs.' },
  { id: 'announcements', label: 'Announcements', text: 'What the Announcement section of the right sidebar shows, and when.' },
  { id: 'requests', label: 'Shop & Ad requests', text: 'Requests members send from Settings → Marketplace settings to open a shop or book an advertisement, and the open shops.' },
  { id: 'community', label: 'Communities', text: 'Pin communities to show them in the right sidebar. With none pinned, the Communities section is not shown.' },
  { id: 'event', label: 'Upcoming Events', text: 'Pin upcoming events to show them in the right sidebar. With none pinned, the Upcoming Events section is not shown.' },
  { id: 'listing', label: 'Marketplace', text: 'Pin marketplace listings to show them in the right sidebar. With none pinned, the Marketplace section is not shown.' },
];

/**
 * Admin Panel → Advertisement & Promotion: every advertisement in one place (15 Dec). Right sidebar ads,
 * feed ads (moved here from Revenue), Announcements (moved here from Content), Shop & Ad requests
 * (moved here from Revenue), and the pinned
 * communities, events and marketplace listings of the right sidebar.
 */
export default function RightSidebarView() {
  const [tab, setTab] = useState<Tab>('ads');
  const current = TABS.find((t) => t.id === tab)!;
  // Finance administrators can link an advertisement to its campaign (database file 11).
  const campaigns = useLoad(() => listCampaigns().then((c) => c.filter((x) => x.status !== 'ended')).catch(() => []), []);
  // Feed ads need the revenue database update (file 11).
  const access = useLoad(() => getFinanceAccess().catch(() => ({ ready: false, canView: false, canManage: false })), []);
  const tabs = TABS.filter((t) => t.id !== 'feed' || access.data?.ready);

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('tab') as Tab | null;
    if (t && TABS.some((x) => x.id === t)) setTab(t);
  }, []);
  const pick = (t: Tab) => {
    setTab(t);
    window.history.replaceState(null, '', t === 'ads' ? '/admin/right-sidebar' : `/admin/right-sidebar?tab=${t}`);
  };

  return (
    <div className={panel.page}>
      <header className={panel.pageHead}>
        <div>
          <h1>Advertisement &amp; Promotion</h1>
          <p>{current.text}</p>
        </div>
      </header>
      <nav className={panel.segs} aria-label="Advertisement and promotion sections">
        {tabs.map((t) => (
          <button key={t.id} type="button" className={`${ui.tab} ${tab === t.id ? ui.tabOn : ''}`} aria-pressed={tab === t.id} onClick={() => pick(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>
      {tab === 'ads' && <AdsPanel campaigns={campaigns.data?.length ? campaigns.data : undefined} />}
      {tab === 'feed' && access.data?.ready && <AdsTab canSeeCampaigns={access.data.canView} />}
      {tab === 'announcements' && <AnnouncementsPanel />}
      {tab === 'requests' && <BookingsTab />}
      {(tab === 'community' || tab === 'event' || tab === 'listing') && <PinPanel kind={tab} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Advertisements                                                      */
/* ------------------------------------------------------------------ */

const NEW_AD: AnnouncementInput = { title: '', body: '', imageUrl: '', linkUrl: '', kind: 'advertisement', active: true, pinned: false, startsAt: null, endsAt: null };
const STATE_LABEL: Record<string, string> = { Live: 'Published', Off: 'Unpublished', Scheduled: 'Scheduled', Ended: 'Ended' };

/** Advertisements of one placement: the right sidebar (max 3) or the main feed (max 10, database file 11). */
export function AdsPanel({ placement = 'right_rail', campaigns }: { placement?: Placement; campaigns?: { id: string; name: string }[] }) {
  const { api, notify } = useSession();
  const list = useLoad(
    () => api.listAnnouncements().then((all) => all.filter((a) => a.kind === 'advertisement' && (a.placement ?? 'right_rail') === placement)),
    [api, placement],
  );
  const max = MAX_ADS[placement];
  const where = placement === 'feed' ? 'the feed' : 'the right sidebar';
  const [form, setForm] = useState<(AnnouncementInput & { id?: string }) | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const ads = list.data ?? [];
  const full = ads.length >= max;

  const upsert = (saved: AnnouncementRecord) => list.setData((cur) => [saved, ...(cur ?? []).filter((x) => x.id !== saved.id)]);

  const setPublished = async (a: AnnouncementRecord, active: boolean) => {
    setBusy(a.id);
    try {
      upsert(await api.saveAnnouncement({ ...a, active }));
      notify(active ? 'Advertisement published.' : 'Advertisement unpublished.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not save.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const remove = async (a: AnnouncementRecord) => {
    if (!window.confirm(`Remove the advertisement “${a.title}”? This cannot be undone.`)) return;
    setBusy(a.id);
    try {
      await api.deleteAnnouncement(a.id);
      list.setData((cur) => cur?.filter((x) => x.id !== a.id) ?? cur);
      notify('Advertisement removed.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not remove.', 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className={panel.page} aria-label="Advertisements">
      <div className={panel.card}>
        <div className={ui.spread}>
          <p className={ui.muted}>
            {ads.length} of {max} {placement === 'feed' ? 'feed ' : ''}advertisements used.
          </p>
          <button type="button" className={shell.primaryBtn} onClick={() => setForm({ ...NEW_AD, placement })} disabled={full || list.loading} title={full ? 'Remove an advertisement to add another.' : undefined}>
            Create advertisement
          </button>
        </div>
      </div>
      {list.loading && (
        <div className={panel.card}>
          <Loading label="Loading advertisements" />
        </div>
      )}
      {list.error && <ErrorState message={list.error} onRetry={list.reload} />}
      {!list.loading && !list.error && ads.length === 0 && (
        <div className={panel.card}>
          <EmptyState icon={<GlobeIcon />} title="No advertisements yet" text={`Create one and publish it to show it in ${where}.`} />
        </div>
      )}
      <div className={panel.postList}>
        {ads.map((a) => {
          const state = liveState(a);
          return (
            <article key={a.id} className={panel.post} aria-label={`Advertisement: ${a.title}`}>
              <div className={panel.postHead}>
                <div className={panel.postWho}>
                  <b>{a.title}</b>
                  <small>
                    {placement === 'feed' ? 'Feed advertisement (Sponsored)' : 'Advertisement'}
                    {a.campaignId && campaigns ? ` · ${campaigns.find((c) => c.id === a.campaignId)?.name ?? 'Campaign'}` : ''}
                    {a.startsAt && ` · from ${new Date(a.startsAt).toLocaleString()}`}
                    {a.endsAt && ` · until ${new Date(a.endsAt).toLocaleString()}`}
                  </small>
                </div>
                <span className={`${panel.pill} ${state === 'Live' ? '' : panel.pillOff}`}>{STATE_LABEL[state] ?? state}</span>
              </div>
              {a.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={a.imageUrl} alt="" className={panel.adPreview} />
              )}
              {a.body && <p className={panel.postText}>{a.body}</p>}
              {a.linkUrl && <p className={ui.hint}>Link: {a.linkUrl}</p>}
              <div className={panel.postActions}>
                <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => setForm({ ...a })} disabled={busy === a.id}>
                  Edit
                </button>
                {a.active ? (
                  <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => setPublished(a, false)} disabled={busy === a.id}>
                    Unpublish
                  </button>
                ) : (
                  <button type="button" className={`${ui.btn} ${ui.btnSm}`} onClick={() => setPublished(a, true)} disabled={busy === a.id}>
                    Publish
                  </button>
                )}
                <button type="button" className={`${ui.btnDanger} ${ui.btnSm}`} onClick={() => remove(a)} disabled={busy === a.id}>
                  Remove
                </button>
              </div>
            </article>
          );
        })}
      </div>
      {form && (
        <AdComposer
          value={form}
          campaigns={campaigns}
          onClose={() => setForm(null)}
          onSaved={(saved) => {
            upsert(saved);
            setForm(null);
            notify(saved.active ? 'Advertisement published.' : 'Advertisement saved as a draft.');
          }}
        />
      )}
    </section>
  );
}

/** Post-like composer: headline, text, image, link, and Publish or Save as draft. */
function AdComposer({
  value,
  campaigns,
  onClose,
  onSaved,
}: {
  value: AnnouncementInput & { id?: string };
  campaigns?: { id: string; name: string }[];
  onClose: () => void;
  onSaved: (a: AnnouncementRecord) => void;
}) {
  const { api } = useSession();
  const [f, setF] = useState(value);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof AnnouncementInput>(k: K, v: AnnouncementInput[K]) => setF((cur) => ({ ...cur, [k]: v }));

  const save = async (active: boolean) => {
    setBusy(true);
    setError(null);
    try {
      onSaved(await api.saveAnnouncement({ ...f, kind: 'advertisement', active }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
      setBusy(false);
    }
  };
  const ready = !!f.title.trim() && !busy && !uploading;

  return (
    <Modal
      title={value.id ? 'Edit advertisement' : 'Create advertisement'}
      onClose={onClose}
      wide
      footer={
        <>
          <button type="button" className={ui.btnGhost} onClick={() => save(false)} disabled={!ready}>
            Save as draft
          </button>
          <button type="button" className={shell.primaryBtn} onClick={() => save(true)} disabled={!ready}>
            {busy ? 'Saving…' : 'Publish'}
          </button>
        </>
      }
    >
      <div className={ui.formGrid}>
        <label className={`${ui.field} ${ui.full}`}>
          <span className={ui.label}>Headline</span>
          <input className={ui.input} value={f.title} maxLength={140} onChange={(e) => set('title', e.target.value)} placeholder="What are you advertising?" />
        </label>
        <label className={`${ui.field} ${ui.full}`}>
          <span className={ui.label}>Text (optional)</span>
          <textarea className={ui.textarea} value={f.body} maxLength={1000} rows={4} onChange={(e) => set('body', e.target.value)} placeholder="A few words about it" />
        </label>
        <div className={ui.full}>
          <ImageField label="Image (optional)" value={f.imageUrl} onChange={(v) => set('imageUrl', v)} onBusy={setUploading} />
        </div>
        <label className={`${ui.field} ${ui.full}`}>
          <span className={ui.label}>Link (optional: https://… or a LOTUS page like /vedic-calendar)</span>
          <input className={ui.input} value={f.linkUrl} onChange={(e) => set('linkUrl', e.target.value)} placeholder="https://" inputMode="url" />
        </label>
        <label className={ui.field}>
          <span className={ui.label}>Show from (optional)</span>
          <input className={ui.input} type="datetime-local" value={toLocal(f.startsAt)} onChange={(e) => set('startsAt', fromLocal(e.target.value))} />
        </label>
        <label className={ui.field}>
          <span className={ui.label}>Show until (optional)</span>
          <input className={ui.input} type="datetime-local" value={toLocal(f.endsAt)} onChange={(e) => set('endsAt', fromLocal(e.target.value))} />
        </label>
        {campaigns && (
          <label className={`${ui.field} ${ui.full}`}>
            <span className={ui.label}>Campaign (optional)</span>
            <select className={ui.select} value={f.campaignId ?? ''} onChange={(e) => set('campaignId', e.target.value || null)}>
              <option value="">No campaign (LOTUS’s own promotion)</option>
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {error && (
        <p className={ui.error} role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Pinned communities, events and listings                             */
/* ------------------------------------------------------------------ */

type PinRow = { id: string; title: string; note: string; imageUrl: string };

function PinPanel({ kind }: { kind: FeaturedKind }) {
  const { api, notify } = useSession();
  const [query, setQuery] = useState('');
  const rows = useLoad<PinRow[]>(async () => {
    if (kind === 'community')
      return (await api.listAllCommunities('')).map((c) => ({ id: c.id, title: c.name, note: `${c.memberCount} members`, imageUrl: c.imageUrl }));
    if (kind === 'event') {
      const from = new Date(new Date().setHours(0, 0, 0, 0));
      const to = new Date(from.getTime() + 366 * 86_400_000);
      return (await api.listEventsBetween(from.toISOString(), to.toISOString())).map((e) => ({
        id: e.id,
        title: e.title,
        note: new Date(e.startsAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }),
        imageUrl: e.imageUrl,
      }));
    }
    return (await api.listListings({ sort: 'newest' })).map((l) => ({ id: l.id, title: l.title, note: `${price(l.price, l.currency)} · ${l.seller.fullName}`, imageUrl: l.imageUrls[0] ?? '' }));
  }, [api, kind]);
  const pinned = useLoad(() => api.listFeatured(), [api]);
  const [busy, setBusy] = useState<string | null>(null);
  const pinnedIds = useMemo(() => new Set((pinned.data ?? []).filter((p) => p.kind === kind).map((p) => p.itemId)), [pinned.data, kind]);
  const q = query.trim().toLowerCase();
  const shown = (rows.data ?? []).filter((r) => !q || r.title.toLowerCase().includes(q)).sort((a, b) => Number(pinnedIds.has(b.id)) - Number(pinnedIds.has(a.id)));

  const toggle = async (r: PinRow) => {
    const on = !pinnedIds.has(r.id);
    setBusy(r.id);
    try {
      await api.setFeatured(kind, r.id, on);
      pinned.setData((cur) => (on ? [...(cur ?? []), { kind, itemId: r.id }] : (cur ?? []).filter((p) => !(p.kind === kind && p.itemId === r.id))));
      notify(on ? `Pinned “${r.title}” to the right sidebar.` : `Unpinned “${r.title}”.`);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not change the pin.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const empty = { community: 'No communities yet', event: 'No upcoming events', listing: 'No active marketplace listings' }[kind];
  return (
    <section className={panel.page} aria-label="Pinned items">
      <div className={panel.toolbar}>
        <label htmlFor="pin-search" className="sr-only">
          Search
        </label>
        <input id="pin-search" className={ui.input} type="search" value={query} placeholder="Search by name" onChange={(e) => setQuery(e.target.value)} style={{ flex: '1 1 28rem' }} />
        <span className={ui.hint}>{pinnedIds.size} pinned</span>
      </div>
      {(rows.loading || pinned.loading) && (
        <div className={panel.card}>
          <Loading label="Loading" />
        </div>
      )}
      {rows.error && <ErrorState message={rows.error} onRetry={rows.reload} />}
      {pinned.error && <ErrorState message={pinned.error} onRetry={pinned.reload} />}
      {!rows.loading && !rows.error && shown.length === 0 && (
        <div className={panel.card}>
          <EmptyState title={q ? 'Nothing matches' : empty} />
        </div>
      )}
      <div className={panel.pinList}>
        {!rows.loading &&
          shown.map((r) => {
            const on = pinnedIds.has(r.id);
            return (
              <div key={r.id} className={panel.pinRow}>
                {r.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.imageUrl} alt="" />
                ) : (
                  <span className={panel.pinNoImg} aria-hidden />
                )}
                <span className={panel.pinText}>
                  <b>{r.title}</b>
                  <small>{r.note}</small>
                </span>
                {on && <span className={panel.pill}>Pinned</span>}
                <button type="button" className={`${on ? ui.btnGhost : ui.btn} ${ui.btnSm}`} onClick={() => toggle(r)} disabled={busy === r.id || pinned.loading} aria-pressed={on}>
                  {on ? 'Unpin' : 'Pin'}
                </button>
              </div>
            );
          })}
      </div>
    </section>
  );
}
