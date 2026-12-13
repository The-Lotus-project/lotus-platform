'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { timeAgo } from '@/lib/lotus';
import { listMyAdminCommunities, listSuperInvites, respondSuperInvite, type SuperInvite } from '@/lib/lotus/communityApi';
import { PlusIcon, UsersIcon } from '@/components/app/AppIcons';
import { useT } from '@/components/app/Preferences';
import { useSession } from '@/components/app/SessionProvider';
import CreatorApplicationModal from '@/components/creator/CreatorApplicationModal';
import { EmptyState, ErrorState, Loading, PageHeader } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import CommunityFormModal from '@/modules/communities/CommunityFormModal';
import { SectionHead } from './SettingsView';
import styles from './settings.module.css';

/**
 * Community settings: only community content. Create a community (needs the Content Creator
 * form, no admin approval), the communities you run, and requests to join a Super Community.
 */
export default function CommunitySettingsView() {
  const t = useT();
  const router = useRouter();
  const { notify, creator, refreshCreator } = useSession();
  const mine = useLoad(() => listMyAdminCommunities(), []);
  const invites = useLoad(() => listSuperInvites(), []);
  const [creating, setCreating] = useState<null | 'community' | 'super'>(null);
  const [applying, setApplying] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const start = (kind: 'community' | 'super') => (creator?.canPublish ? setCreating(kind) : setApplying(true));

  const answer = async (inv: SuperInvite, accept: boolean) => {
    setBusy(inv.id);
    try {
      await respondSuperInvite(inv.id, accept);
      notify(accept ? `${inv.communityName} is now part of ${inv.superName}.` : 'Request declined.');
      invites.reload();
      mine.reload();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'That did not work.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const received = (invites.data ?? []).filter((i) => i.forMe && i.status === 'pending');
  const sent = (invites.data ?? []).filter((i) => !i.forMe);

  return (
    <div className={ui.page}>
      <Link href="/settings" className={styles.back}>
        ← {t('Settings')}
      </Link>
      <PageHeader eyebrow="Settings" title="Community settings" subtitle="Create communities, manage the ones you run and answer Super Community requests." />

      <section className={ui.card} aria-labelledby="s-create-comm">
        <SectionHead
          id="s-create-comm"
          icon={<UsersIcon />}
          title="Create a community"
          text="No admin approval is needed. You only need to have completed the Content Creator form. You become the community's admin."
        />
        <div className={ui.row}>
          <button type="button" className={ui.btn} onClick={() => start('community')} disabled={!creator}>
            <PlusIcon /> Create community
          </button>
          <button type="button" className={ui.btnGhost} onClick={() => start('super')} disabled={!creator}>
            <PlusIcon /> Create a Super Community
          </button>
        </div>
      </section>

      {(received.length > 0 || invites.loading) && (
        <section className={ui.card} aria-labelledby="s-invites">
          <h2 id="s-invites" className={ui.h2}>
            Requests to join a Super Community
          </h2>
          <p className={ui.hint}>Your community joins only if you accept. Its posts, members and settings stay the same.</p>
          {invites.loading && <Loading lines={2} />}
          <div className={ui.list}>
            {received.map((i) => (
              <div key={i.id} className={ui.listRow}>
                <span className={ui.listMain}>
                  <b>
                    Add {i.communityName} to {i.superName}?
                  </b>
                  <small>
                    Asked by {i.requestedBy.fullName} · {timeAgo(i.createdAt)}
                  </small>
                </span>
                <div className={ui.row}>
                  <button type="button" className={`${ui.btn} ${ui.btnSm}`} onClick={() => answer(i, true)} disabled={busy === i.id}>
                    Accept
                  </button>
                  <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => answer(i, false)} disabled={busy === i.id}>
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className={ui.card} aria-labelledby="s-my-comms">
        <h2 id="s-my-comms" className={ui.h2}>
          Communities I run
        </h2>
        {mine.loading && <Loading lines={2} />}
        {mine.error && <ErrorState message={mine.error} onRetry={mine.reload} />}
        {mine.data?.length === 0 && <EmptyState title="You do not run a community yet." />}
        <div className={ui.list}>
          {mine.data?.map((c) => (
            <div key={c.id} className={ui.listRow}>
              <span className={ui.listMain}>
                <b>{c.name}</b>
                <small>{c.isSuper ? 'Super Community' : c.parentId ? 'Part of a Super Community' : 'Community'}</small>
              </span>
              <Link href={`/groups/${c.id}?tab=manage`} className={`${ui.btnGhost} ${ui.btnSm}`}>
                Manage
              </Link>
            </div>
          ))}
        </div>
      </section>

      {sent.length > 0 && (
        <section className={ui.card} aria-labelledby="s-sent-invites">
          <h2 id="s-sent-invites" className={ui.h2}>
            Requests you sent
          </h2>
          <div className={ui.list}>
            {sent.map((i) => (
              <div key={i.id} className={ui.listRow}>
                <span className={ui.listMain}>
                  <b>
                    {i.communityName} → {i.superName}
                  </b>
                  <small>
                    {i.status === 'pending' ? 'Waiting for its admin' : i.status === 'accepted' ? 'Accepted' : 'Declined'} · {timeAgo(i.createdAt)}
                  </small>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {creating && (
        <CommunityFormModal
          superDefault={creating === 'super'}
          onClose={() => setCreating(null)}
          onSaved={(id) => {
            setCreating(null);
            router.push(`/groups/${id}`);
          }}
        />
      )}
      {applying && (
        <CreatorApplicationModal application={creator?.application ?? null} onClose={() => setApplying(false)} onSubmitted={() => refreshCreator().catch(() => undefined)} />
      )}
    </div>
  );
}
