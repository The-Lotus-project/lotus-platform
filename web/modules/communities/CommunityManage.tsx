'use client';

import Link from 'next/link';
import { useState } from 'react';
import { compactNumber, timeAgo } from '@/lib/lotus';
import {
  decideJoinRequest,
  getCommunityStats,
  listCommunityCards,
  listCommunityMembersWithRoles,
  listCommunityReports,
  listJoinRequests,
  myAdminCommunityIds,
  removeMember,
  resolveCommunityReport,
  requestSuperLink,
  setCommunityParent,
  setMemberRole,
  type CommunityInfo,
  type CommunityRole,
} from '@/lib/lotus/communityApi';
import Avatar from '@/components/app/Avatar';
import { useSession } from '@/components/app/SessionProvider';
import { EmptyState, ErrorState, Loading, Notice } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import { FlagIcon, UsersIcon } from '@/components/app/AppIcons';
import styles from './communities.module.css';

/**
 * Community Admin and Moderator controls: statistics, join requests, reports,
 * members and roles, and (Super Communities) the communities grouped under it.
 * Every button is checked again by the database.
 */
export default function CommunityManage({ c, onChanged }: { c: CommunityInfo; onChanged: () => void }) {
  const { me, notify, creator } = useSession();
  const lotusAdmin = Boolean(creator?.isAdmin);
  const isAdmin = c.myRole === 'admin' || lotusAdmin;
  const stats = useLoad(() => getCommunityStats(c.id), [c.id]);
  const requests = useLoad(() => listJoinRequests(c.id), [c.id]);
  const reports = useLoad(() => listCommunityReports(c.id), [c.id]);
  const members = useLoad(() => listCommunityMembersWithRoles(c.id), [c.id]);
  const mine = useLoad(async () => {
    if (!c.isSuper) return [];
    // Every community that is free to join a Super Community. Your own join at once;
    // someone else's joins only when its admin accepts (LOTUS admins add directly).
    const [all, adminOf] = await Promise.all([listCommunityCards(), lotusAdmin ? Promise.resolve(null) : myAdminCommunityIds()]);
    return all
      .filter((x) => !x.isSuper && !x.parentId && x.id !== c.id)
      .map((x) => ({ ...x, own: !adminOf || adminOf.has(x.id) }));
  }, [c.id, c.isSuper, lotusAdmin]);
  const [attach, setAttach] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const act = async (key: string, fn: () => Promise<void>, ok: string, reload: () => void) => {
    setBusy(key);
    try {
      await fn();
      notify(ok);
      reload();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'That did not work.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const s = stats.data;
  const tiles: [string, number | undefined][] = s
    ? [
        ['Members', s.members],
        ['Moderators', s.moderators],
        ['Posts', s.posts],
        ['Posts this week', s.postsLast7Days],
        ['Comments', s.comments],
        ['Likes', s.likes],
        ...(c.isSuper
          ? ([
              ['Sub-communities', s.subCommunities],
              ['Members across the network', s.networkMembers],
              ['Posts across the network', s.networkPosts],
            ] as [string, number | undefined][])
          : []),
      ]
    : [];

  return (
    <div className={ui.stack}>
      {!c.upgraded && <Notice>Join requests, reports, roles and statistics need the LOTUS database update for communities (file 10).</Notice>}

      {tiles.length > 0 && (
        <section>
          <h3 className={styles.sectionTitle}>Statistics</h3>
          <div className={styles.statGrid}>
            {tiles.map(([label, n]) => (
              <div key={label} className={styles.stat}>
                <b>{compactNumber(n ?? 0)}</b>
                <small>{label}</small>
              </div>
            ))}
          </div>
        </section>
      )}

      {(c.visibility === 'private' || (requests.data?.length ?? 0) > 0) && (
        <section>
          <h3 className={styles.sectionTitle}>Join requests {requests.data?.length ? `(${requests.data.length})` : ''}</h3>
          {requests.loading && <Loading label="Loading requests" />}
          {requests.data?.length === 0 && <p className={ui.hint}>No one is waiting to join.</p>}
          {requests.data?.map((r) => (
            <div key={r.id} className={styles.manageRow}>
              <Avatar user={r.user} size={40} />
              <div className={styles.manageMain}>
                <b>{r.user.fullName}</b>
                <small>
                  @{r.user.username} · {timeAgo(r.createdAt)}
                </small>
                {r.message && <p>{r.message}</p>}
              </div>
              <button type="button" className={`${ui.btn} ${ui.btnSm}`} disabled={busy === r.id} onClick={() => act(r.id, () => decideJoinRequest(r.id, true), `${r.user.fullName} joined.`, () => (requests.reload(), onChanged()))}>
                Approve
              </button>
              <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} disabled={busy === r.id} onClick={() => act(r.id, () => decideJoinRequest(r.id, false), 'Request declined.', requests.reload)}>
                Decline
              </button>
            </div>
          ))}
        </section>
      )}

      <section>
        <h3 className={styles.sectionTitle}>Reported posts {reports.data?.length ? `(${reports.data.length})` : ''}</h3>
        {reports.loading && <Loading label="Loading reports" />}
        {reports.data?.length === 0 && <p className={ui.hint}>No open reports. Reports about this community’s posts appear here and in the LOTUS Admin Panel.</p>}
        {reports.data?.map((r) => (
          <div key={r.id} className={styles.manageRow}>
            <span className={styles.manageIcon}>
              <FlagIcon />
            </span>
            <div className={styles.manageMain}>
              <b>{r.reason[0].toUpperCase() + r.reason.slice(1)}</b>
              <small>
                {timeAgo(r.createdAt)} · <Link href={`/groups/${c.id}?post=${r.postId}`}>Open post</Link>
              </small>
              {r.snapshotText && <p>“{r.snapshotText.slice(0, 200)}”</p>}
              {r.details && <p className={ui.hint}>{r.details}</p>}
            </div>
            <button type="button" className={`${ui.btnDanger} ${ui.btnSm}`} disabled={busy === r.id} onClick={() => act(r.id, () => resolveCommunityReport(r.id, 'actioned', 'hide'), 'Post hidden.', reports.reload)}>
              Hide post
            </button>
            <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} disabled={busy === r.id} onClick={() => act(r.id, () => resolveCommunityReport(r.id, 'dismissed', 'none'), 'Report dismissed.', reports.reload)}>
              Dismiss
            </button>
          </div>
        ))}
      </section>

      {c.isSuper && (
        <section>
          <h3 className={styles.sectionTitle}>Communities in this Super Community</h3>
          <p className={ui.hint}>
            Grouping never moves or deletes anything: each community keeps its members, posts, settings and moderators. Its public posts also appear in the central feed here.
            To add a community you must be an admin of both (or a LOTUS admin).
          </p>
          {c.children.length === 0 && <p className={ui.hint}>No communities grouped yet.</p>}
          {c.children.map((k) => (
            <div key={k.id} className={styles.manageRow}>
              <span className={styles.manageIcon}>
                <UsersIcon />
              </span>
              <div className={styles.manageMain}>
                <Link href={`/groups/${k.id}`}>
                  <b>{k.name}</b>
                </Link>
                <small>
                  {compactNumber(k.memberCount)} members · {k.visibility === 'private' ? 'Private (posts stay inside it)' : 'Public'}
                </small>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  className={`${ui.btnGhost} ${ui.btnSm}`}
                  disabled={busy === k.id}
                  onClick={() =>
                    window.confirm(`Detach “${k.name}”? It stays as an independent community with all its posts and members.`) &&
                    act(k.id, () => setCommunityParent(k.id, null), `${k.name} detached.`, onChanged)
                  }
                >
                  Detach
                </button>
              )}
            </div>
          ))}
          {isAdmin && (mine.data?.length ?? 0) > 0 && (
            <div className={ui.row} style={{ marginTop: '1rem' }}>
              <select className={ui.select} style={{ width: 'auto', flex: '1 1 24rem' }} value={attach} onChange={(e) => setAttach(e.target.value)} aria-label="Community to add">
                <option value="">Add an existing community…</option>
                {mine.data?.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                    {x.own ? '' : ' (its admin is asked first)'}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className={ui.btn}
                disabled={!attach || busy === 'attach'}
                onClick={() => {
                  const own = mine.data?.find((x) => x.id === attach)?.own;
                  if (lotusAdmin) return act('attach', () => setCommunityParent(attach, c.id), 'Community added.', () => (setAttach(''), onChanged()));
                  setBusy('attach');
                  requestSuperLink(c.id, attach)
                    .then((r) => {
                      notify(r === 'added' ? 'Community added.' : 'Request sent. The community joins when its admin accepts.');
                      setAttach('');
                      if (r === 'added' || own) onChanged();
                    })
                    .catch((e) => notify(e instanceof Error ? e.message : 'That did not work.', 'error'))
                    .finally(() => setBusy(null));
                }}
              >
                Add
              </button>
            </div>
          )}
        </section>
      )}

      <section>
        <h3 className={styles.sectionTitle}>Members and roles</h3>
        <p className={ui.hint}>Admins manage settings, roles and members. Moderators pin, hide and delete posts and comments, answer join requests and reports, and remove members.</p>
        {members.loading && <Loading label="Loading members" />}
        {members.error && <ErrorState message={members.error} onRetry={members.reload} />}
        {members.data?.length === 0 && <EmptyState icon={<UsersIcon />} title="No members yet" text="" />}
        {members.data?.map((m) => (
          <div key={m.id} className={styles.manageRow}>
            <Avatar user={m} size={40} />
            <div className={styles.manageMain}>
              <b>{m.fullName}</b>
              <small>@{m.username}</small>
            </div>
            {isAdmin && m.id !== me.id ? (
              <select
                className={ui.select}
                style={{ width: 'auto', flex: 'none' }}
                value={m.role}
                disabled={busy === m.id}
                aria-label={`Role of ${m.fullName}`}
                onChange={(e) => act(m.id, () => setMemberRole(c.id, m.id, e.target.value as CommunityRole), 'Role updated.', members.reload)}
              >
                <option value="member">Member</option>
                <option value="moderator">Moderator</option>
                <option value="admin">Admin</option>
              </select>
            ) : (
              <span className={ui.badge}>{m.role === 'admin' ? 'Admin' : m.role === 'moderator' ? 'Moderator' : 'Member'}</span>
            )}
            {m.role === 'member' && m.id !== me.id && (
              <button
                type="button"
                className={`${ui.btnGhost} ${ui.btnSm}`}
                disabled={busy === m.id}
                onClick={() => window.confirm(`Remove ${m.fullName} from ${c.name}?`) && act(m.id, () => removeMember(c.id, m.id), 'Member removed.', () => (members.reload(), onChanged()))}
              >
                Remove
              </button>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
