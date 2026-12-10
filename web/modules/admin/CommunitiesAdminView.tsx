'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useSession } from '@/components/app/SessionProvider';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import { toLotusError } from '@/lib/lotus/errors';
import { getSupabase } from '@/lib/supabase/client';
import panel from './panel.module.css';

interface Row {
  id: string;
  name: string;
  description: string;
  parentId: string | null;
  createdAt: string;
  members: number;
  posts: number;
}

const count = (v: unknown) => (Array.isArray(v) ? Number((v[0] as { count?: number } | undefined)?.count ?? 0) : 0);

async function loadCommunities(): Promise<Row[]> {
  const res = await getSupabase()
    .from('communities')
    .select('id, name, description, parent_id, created_at, community_members(count), community_posts(count)')
    .order('name')
    .limit(500);
  if (res.error) throw toLotusError(res.error, 'Communities');
  return (res.data ?? []).map((r: Record<string, unknown>) => ({
    id: String(r.id),
    name: String(r.name),
    description: String(r.description ?? ''),
    parentId: r.parent_id == null ? null : String(r.parent_id),
    createdAt: String(r.created_at ?? ''),
    members: count(r.community_members),
    posts: count(r.community_posts),
  }));
}

/**
 * Community Management (section 4), stage 1: every community with its members, posts and
 * the Super Community it belongs to, with open and delete. Stage 2 adds community feeds
 * (photo, video, pinned posts, rules), Super Community management and creator profiles.
 */
export default function CommunitiesAdminView() {
  const { api, notify } = useSession();
  const list = useLoad(loadCommunities, []);
  const [q, setQ] = useState('');
  const rows = useMemo(() => list.data ?? [], [list.data]);
  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const parents = useMemo(() => new Set(rows.filter((r) => r.parentId).map((r) => r.parentId as string)), [rows]);
  const shown = rows.filter((r) => !q.trim() || r.name.toLowerCase().includes(q.trim().toLowerCase()));

  const remove = async (r: Row) => {
    const kids = rows.filter((x) => x.parentId === r.id).length;
    const ok = window.confirm(
      `Delete the community “${r.name}”?\n\nIts ${r.members} membership${r.members === 1 ? '' : 's'} and ${r.posts} discussion post${r.posts === 1 ? '' : 's'} are deleted with it. This cannot be undone.` +
        (kids ? `\n\n${kids} communit${kids === 1 ? 'y is' : 'ies are'} grouped under it. They are kept and become independent again.` : ''),
    );
    if (!ok) return;
    try {
      await api.deleteCommunity(r.id);
      list.setData((d) => (d ?? []).filter((x) => x.id !== r.id).map((x) => (x.parentId === r.id ? { ...x, parentId: null } : x)));
      notify('Community deleted.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'The community could not be deleted.', 'error');
    }
  };

  return (
    <div className={panel.page}>
      <header className={panel.pageHead}>
        <div>
          <h1>Community Management</h1>
          <p>
            {rows.length} communit{rows.length === 1 ? 'y' : 'ies'}, {parents.size} of them Super Communit{parents.size === 1 ? 'y' : 'ies'} (a community with others grouped under it).
          </p>
        </div>
        <Link href="/groups" className={`${ui.btn} ${ui.btnSm}`}>
          Create community
        </Link>
      </header>

      <section className={panel.card}>
        <div className={panel.toolbar} style={{ marginBottom: '1.2rem' }}>
          <input type="search" className={ui.input} placeholder="Search communities" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search communities" />
        </div>
        {list.loading && !list.data && <Loading lines={4} />}
        {list.error && <ErrorState message={list.error} onRetry={list.reload} />}
        {list.data && shown.length === 0 && <EmptyState title={rows.length ? 'No matches' : 'No communities yet'} text={rows.length ? 'Try another name.' : 'Create the first community from the Communities page.'} />}
        {shown.length > 0 && (
          <div className={panel.tableWrap}>
            <table className={panel.table}>
              <thead>
                <tr>
                  <th>Community</th>
                  <th>Type</th>
                  <th className={panel.num}>Members</th>
                  <th className={panel.num}>Posts</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <b>{r.name}</b>
                      {r.description && <small className={panel.rowNote}>{r.description.slice(0, 120)}</small>}
                    </td>
                    <td>
                      {parents.has(r.id) ? (
                        <span className={`${panel.pill} ${panel.pillBrand}`}>Super Community</span>
                      ) : r.parentId ? (
                        <span className={`${panel.pill} ${panel.pillGrey}`}>In {byId.get(r.parentId)?.name ?? 'a Super Community'}</span>
                      ) : (
                        <span className={`${panel.pill} ${panel.pillGrey}`}>Community</span>
                      )}
                    </td>
                    <td className={panel.num}>{r.members.toLocaleString()}</td>
                    <td className={panel.num}>{r.posts.toLocaleString()}</td>
                    <td>
                      <span className={panel.formActions} style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                        <Link href={`/groups/${r.id}`} className={`${ui.btnGhost} ${ui.btnSm}`}>
                          Open
                        </Link>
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

      <section className={panel.card} aria-labelledby="comm-next">
        <h2 id="comm-next" className={panel.cardTitle}>
          Coming in stage 2
        </h2>
        <ul className={panel.depList}>
          <li>Community feeds with photo and video posts, likes, comments, shares, pinned posts and community rules.</li>
          <li>Super Community management: group and detach communities without touching their members or posts, central feed, moderators and statistics.</li>
          <li>Community requests, categories, creator profiles and community reports.</li>
        </ul>
      </section>
    </div>
  );
}
