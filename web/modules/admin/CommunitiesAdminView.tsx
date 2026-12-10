'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useSession } from '@/components/app/SessionProvider';
import { EmptyState, ErrorState, Loading, Notice } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import { toLotusError } from '@/lib/lotus/errors';
import {
  decideCommunityRequest,
  getAdminCommunityOverview,
  listCommunityRequests,
  setCommunityCreator,
  setCommunityParent,
  type AdminCommunityRow,
  type CommunityRequest,
} from '@/lib/lotus/communityApi';
import { getSupabase } from '@/lib/supabase/client';
import panel from './panel.module.css';

type Tab = 'all' | 'super' | 'requests';

const count = (v: unknown) => (Array.isArray(v) ? Number((v[0] as { count?: number } | undefined)?.count ?? 0) : 0);

/** Before database file 10: the stage 1 list (members, posts, parent). */
async function loadLegacy(): Promise<AdminCommunityRow[]> {
  const res = await getSupabase()
    .from('communities')
    .select('id, name, parent_id, created_at, community_members(count), community_posts(count)')
    .order('name')
    .limit(500);
  if (res.error) throw toLotusError(res.error, 'Communities');
  const rows = (res.data ?? []) as Record<string, unknown>[];
  const parents = new Set(rows.filter((r) => r.parent_id != null).map((r) => String(r.parent_id)));
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    parentId: r.parent_id == null ? null : String(r.parent_id),
    isSuper: parents.has(String(r.id)),
    visibility: 'public',
    category: '',
    createdAt: (r.created_at as string) ?? null,
    creator: null,
    members: count(r.community_members),
    moderators: 0,
    posts: count(r.community_posts),
    postsLast7Days: 0,
    hiddenPosts: 0,
    openReports: 0,
    pendingJoinRequests: 0,
  }));
}

async function load() {
  const o = await getAdminCommunityOverview();
  if (o) return { upgraded: true, pendingRequests: o.pendingCommunityRequests, rows: o.communities };
  return { upgraded: false, pendingRequests: 0, rows: await loadLegacy() };
}

/**
 * Community Management (section 4): every community with its figures, Super Communities
 * (group and detach without touching members or posts), creators, and community requests.
 */
export default function CommunitiesAdminView() {
  const { api, notify } = useSession();
  const data = useLoad(load, []);
  const [tab, setTab] = useState<Tab>('all');
  const [q, setQ] = useState('');
  const rows = useMemo(() => data.data?.rows ?? [], [data.data]);
  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const supers = rows.filter((r) => r.isSuper);
  const shown = rows.filter((r) => !q.trim() || r.name.toLowerCase().includes(q.trim().toLowerCase()));
  const upgraded = Boolean(data.data?.upgraded);
  const totals = rows.reduce((a, r) => ({ members: a.members + r.members, posts: a.posts + r.posts, reports: a.reports + r.openReports }), { members: 0, posts: 0, reports: 0 });

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      notify(ok);
      data.reload();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'That did not work.', 'error');
    }
  };

  const remove = async (r: AdminCommunityRow) => {
    const kids = rows.filter((x) => x.parentId === r.id).length;
    const ok = window.confirm(
      `Delete the community “${r.name}”?\n\nIts ${r.members} membership${r.members === 1 ? '' : 's'} and ${r.posts} post${r.posts === 1 ? '' : 's'} are deleted with it. This cannot be undone.` +
        (kids ? `\n\n${kids} communit${kids === 1 ? 'y is' : 'ies are'} grouped under it. They are kept and become independent again.` : ''),
    );
    if (ok) await run(() => api.deleteCommunity(r.id), 'Community deleted.');
  };

  const toggleSuper = (r: AdminCommunityRow) =>
    run(async () => {
      const res = await getSupabase().from('communities').update({ is_super: !r.isSuper }).eq('id', r.id).select('id');
      if (res.error) throw toLotusError(res.error, 'Communities');
    }, r.isSuper ? `${r.name} is a regular community again.` : `${r.name} is now a Super Community.`);

  const assignCreator = async (r: AdminCommunityRow) => {
    const handle = window.prompt(`Username of the new Community Creator of “${r.name}” (they become its admin):`, r.creator?.username ?? '');
    if (!handle?.trim()) return;
    const res = await getSupabase().from('profiles').select('id').eq('username', handle.trim().replace(/^@/, '')).maybeSingle();
    if (!res.data) return notify('No member with that username.', 'error');
    await run(() => setCommunityCreator(r.id, (res.data as { id: string }).id), 'Community Creator updated.');
  };

  return (
    <div className={panel.page}>
      <header className={panel.pageHead}>
        <div>
          <h1>Community Management</h1>
          <p>
            {rows.length} communit{rows.length === 1 ? 'y' : 'ies'}, {supers.length} Super Communit{supers.length === 1 ? 'y' : 'ies'} · {totals.members.toLocaleString()} memberships ·{' '}
            {totals.posts.toLocaleString()} posts
            {upgraded && ` · ${totals.reports} open report${totals.reports === 1 ? '' : 's'}`}
          </p>
        </div>
        <Link href="/groups" className={`${ui.btn} ${ui.btnSm}`}>
          Create community
        </Link>
      </header>

      {!upgraded && data.data && (
        <Notice>
          Super Communities, community requests, private communities and the new statistics start working once the LOTUS database update for communities (file 10) is applied.
        </Notice>
      )}

      <div className={ui.tabs} role="tablist" aria-label="Community management">
        {(
          [
            ['all', 'All communities'],
            ['super', `Super Communities (${supers.length})`],
            ['requests', `Community requests${data.data?.pendingRequests ? ` (${data.data.pendingRequests})` : ''}`],
          ] as [Tab, string][]
        ).map(([t, label]) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={`${ui.tab} ${tab === t ? ui.tabOn : ''}`} onClick={() => setTab(t)}>
            {label}
          </button>
        ))}
      </div>

      {data.loading && !data.data && <Loading lines={4} />}
      {data.error && <ErrorState message={data.error} onRetry={data.reload} />}

      {tab === 'all' && data.data && (
        <section className={panel.card}>
          <div className={panel.toolbar} style={{ marginBottom: '1.2rem' }}>
            <input type="search" className={ui.input} placeholder="Search communities" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search communities" />
          </div>
          {shown.length === 0 && <EmptyState title={rows.length ? 'No matches' : 'No communities yet'} text={rows.length ? 'Try another name.' : 'Create the first community from the Communities page.'} />}
          {shown.length > 0 && (
            <div className={panel.tableWrap}>
              <table className={panel.table}>
                <thead>
                  <tr>
                    <th>Community</th>
                    <th>Type</th>
                    <th className={panel.num}>Members</th>
                    <th className={panel.num}>Posts</th>
                    {upgraded && <th className={panel.num}>This week</th>}
                    {upgraded && <th className={panel.num}>Reports</th>}
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <b>{r.name}</b>
                        <small className={panel.rowNote}>
                          {[r.category, r.visibility === 'private' ? 'Private' : '', r.creator ? `Creator @${r.creator.username}` : '', r.pendingJoinRequests ? `${r.pendingJoinRequests} waiting to join` : '']
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                      </td>
                      <td>
                        {r.isSuper ? (
                          <span className={`${panel.pill} ${panel.pillBrand}`}>Super Community</span>
                        ) : r.parentId ? (
                          <span className={`${panel.pill} ${panel.pillGrey}`}>In {byId.get(r.parentId)?.name ?? 'a Super Community'}</span>
                        ) : (
                          <span className={`${panel.pill} ${panel.pillGrey}`}>Community</span>
                        )}
                      </td>
                      <td className={panel.num}>{r.members.toLocaleString()}</td>
                      <td className={panel.num}>{r.posts.toLocaleString()}</td>
                      {upgraded && <td className={panel.num}>{r.postsLast7Days.toLocaleString()}</td>}
                      {upgraded && <td className={panel.num}>{r.openReports ? <b>{r.openReports}</b> : 0}</td>}
                      <td>
                        <span className={panel.formActions} style={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                          <Link href={`/groups/${r.id}`} className={`${ui.btnGhost} ${ui.btnSm}`}>
                            Open
                          </Link>
                          {upgraded && (
                            <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => assignCreator(r)}>
                              Creator
                            </button>
                          )}
                          {upgraded && !r.parentId && (
                            <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => toggleSuper(r)}>
                              {r.isSuper ? 'Turn off Super' : 'Make Super'}
                            </button>
                          )}
                          <button type="button" className={`${ui.btnDanger} ${ui.btnSm}`} onClick={() => remove(r)}>
                            Delete
                          </button>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === 'super' && data.data && (
        <>
          {supers.length === 0 && (
            <section className={panel.card}>
              <EmptyState title="No Super Communities yet" text="Create one from the Communities page, or use Make Super on an existing community, then group communities under it here." />
            </section>
          )}
          {supers.map((s) => (
            <SuperCard key={s.id} s={s} rows={rows} upgraded={upgraded} onRun={run} />
          ))}
          <section className={panel.card}>
            <h2 className={panel.cardTitle}>How Super Communities work</h2>
            <ul className={panel.depList}>
              <li>A community belongs to at most one Super Community, and a Super Community cannot sit inside another.</li>
              <li>Grouping and detaching never delete, merge or move members, posts, settings or moderators.</li>
              <li>Central feed: the Super Community’s own posts plus posts of its public communities. Posts of private communities stay inside them; every post appears once.</li>
              <li>Moderation stays separate: Super Community moderators handle its own posts, each community’s moderators handle theirs. LOTUS admins can act everywhere.</li>
            </ul>
          </section>
        </>
      )}

      {tab === 'requests' && <Requests upgraded={upgraded} onDecided={data.reload} />}
    </div>
  );
}

function SuperCard({ s, rows, upgraded, onRun }: { s: AdminCommunityRow; rows: AdminCommunityRow[]; upgraded: boolean; onRun: (fn: () => Promise<unknown>, ok: string) => Promise<void> }) {
  const [pick, setPick] = useState('');
  const kids = rows.filter((r) => r.parentId === s.id);
  const free = rows.filter((r) => !r.isSuper && !r.parentId);
  return (
    <section className={panel.card}>
      <h2 className={panel.cardTitle}>
        <Link href={`/groups/${s.id}`}>{s.name}</Link>
      </h2>
      <p className={panel.rowNote}>
        {kids.length} communit{kids.length === 1 ? 'y' : 'ies'} · {(s.members + kids.reduce((a, k) => a + k.members, 0)).toLocaleString()} memberships ·{' '}
        {(s.posts + kids.reduce((a, k) => a + k.posts, 0)).toLocaleString()} posts across the network
        {s.creator ? ` · Creator @${s.creator.username}` : ''}
      </p>
      {kids.length > 0 && (
        <div className={panel.tableWrap}>
          <table className={panel.table}>
            <tbody>
              {kids.map((k) => (
                <tr key={k.id}>
                  <td>
                    <b>{k.name}</b>
                    <small className={panel.rowNote}>{k.visibility === 'private' ? 'Private: its posts stay out of the central feed' : 'Public: its posts appear in the central feed'}</small>
                  </td>
                  <td className={panel.num}>{k.members} members</td>
                  <td className={panel.num}>{k.posts} posts</td>
                  <td>
                    <button
                      type="button"
                      className={`${ui.btnGhost} ${ui.btnSm}`}
                      disabled={!upgraded}
                      onClick={() =>
                        window.confirm(`Detach “${k.name}” from ${s.name}? It stays as an independent community with all its posts and members.`) &&
                        onRun(() => setCommunityParent(k.id, null), `${k.name} detached.`)
                      }
                    >
                      Detach
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {upgraded && free.length > 0 && (
        <div className={panel.formActions} style={{ marginTop: '1.2rem' }}>
          <select className={ui.select} style={{ width: 'auto', flex: '1 1 24rem' }} value={pick} onChange={(e) => setPick(e.target.value)} aria-label={`Community to add to ${s.name}`}>
            <option value="">Add an existing community…</option>
            {free.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
          <button type="button" className={`${ui.btn} ${ui.btnSm}`} disabled={!pick} onClick={() => onRun(() => setCommunityParent(pick, s.id), 'Community added.').then(() => setPick(''))}>
            Add
          </button>
        </div>
      )}
    </section>
  );
}

function Requests({ upgraded, onDecided }: { upgraded: boolean; onDecided: () => void }) {
  const { notify } = useSession();
  const list = useLoad(() => listCommunityRequests(), []);
  const [busy, setBusy] = useState<string | null>(null);

  if (!upgraded) return <Notice>Community requests start working once the database update for communities (file 10) is applied.</Notice>;

  const decide = async (r: CommunityRequest, approve: boolean) => {
    const note = window.prompt(approve ? 'Optional note to the member:' : 'Why is it not approved? (sent to the member, optional)', '') ?? null;
    if (note === null) return;
    setBusy(r.id);
    try {
      await decideCommunityRequest(r.id, approve, note);
      notify(approve ? `“${r.name}” created. @${r.requester.username} is its Community Creator.` : 'Request declined.');
      list.reload();
      onDecided();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'That did not work.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const pending = (list.data ?? []).filter((r) => r.status === 'pending');
  const done = (list.data ?? []).filter((r) => r.status !== 'pending').slice(0, 30);
  return (
    <section className={panel.card}>
      {list.loading && <Loading lines={3} />}
      {list.error && <ErrorState message={list.error} onRetry={list.reload} />}
      {list.data && pending.length === 0 && <EmptyState title="No requests waiting" text="Members ask for new communities from the Communities page." />}
      {pending.map((r) => (
        <div key={r.id} className={panel.settingRow}>
          <div>
            <b>{r.name}</b>
            <small className={panel.rowNote}>
              by <Link href={`/profile/${r.requester.username}`}>@{r.requester.username}</Link> · {r.visibility === 'private' ? 'Private' : 'Public'}
              {r.category ? ` · ${r.category}` : ''} · {new Date(r.createdAt).toLocaleDateString('en-IN')}
            </small>
            {r.description && <p className={panel.rowNote}>{r.description}</p>}
            {r.reason && <p className={panel.rowNote}>Why: {r.reason}</p>}
          </div>
          <span className={panel.formActions}>
            <button type="button" className={`${ui.btn} ${ui.btnSm}`} disabled={busy === r.id} onClick={() => decide(r, true)}>
              Approve
            </button>
            <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} disabled={busy === r.id} onClick={() => decide(r, false)}>
              Decline
            </button>
          </span>
        </div>
      ))}
      {done.length > 0 && (
        <>
          <h2 className={panel.cardTitle} style={{ marginTop: '2rem' }}>
            Decided
          </h2>
          {done.map((r) => (
            <div key={r.id} className={panel.settingRow}>
              <div>
                <b>{r.name}</b>
                <small className={panel.rowNote}>
                  @{r.requester.username} · {r.status === 'approved' ? 'Approved' : 'Declined'}
                  {r.adminNote ? ` · “${r.adminNote}”` : ''}
                </small>
              </div>
              {r.communityId && (
                <Link href={`/groups/${r.communityId}`} className={`${ui.btnGhost} ${ui.btnSm}`}>
                  Open
                </Link>
              )}
            </div>
          ))}
        </>
      )}
    </section>
  );
}
