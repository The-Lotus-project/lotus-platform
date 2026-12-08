'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { Friend, Profile } from '@/lib/lotus';
import Avatar from '@/components/app/Avatar';
import { useSession } from '@/components/app/SessionProvider';
import styles from '../profile.module.css';

/** Soulmate tab: Soulmates, and for the owner, requests to accept or decline. */
export default function FriendsTab({ profile, isMe }: { profile: Profile; isMe: boolean }) {
  const { api, notify } = useSession();
  const [list, setList] = useState<Friend[] | null>(null);

  useEffect(() => {
    api.listFriends(profile.id).then(setList).catch(() => setList([]));
  }, [api, profile.id]);

  const respond = async (f: Friend, accept: boolean) => {
    try {
      await api.respondFriendRequest(f.profile.id, accept);
      setList((l) => (l ?? []).flatMap((x) => (x.profile.id !== f.profile.id ? [x] : accept ? [{ ...x, status: 'friends' as const }] : [])));
      notify(accept ? `You and ${f.profile.fullName} are now Soulmates.` : 'Request declined.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Something went wrong.', 'error');
    }
  };

  const unfriend = async (f: Friend) => {
    const msg = f.status === 'friends' ? `Remove ${f.profile.fullName} from your Soulmates?` : 'Cancel this Soulmate request?';
    if (!window.confirm(msg)) return;
    try {
      await api.removeFriend(f.profile.id);
      setList((l) => (l ?? []).filter((x) => x.profile.id !== f.profile.id));
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Something went wrong.', 'error');
    }
  };

  if (!list) return <section className={styles.panel}>Loading…</section>;

  const requests = list.filter((f) => f.status === 'request_received');
  const friends = list.filter((f) => f.status === 'friends');
  const sent = list.filter((f) => f.status === 'request_sent');

  const row = (f: Friend, actions: React.ReactNode) => (
    <div key={f.profile.id} className={styles.person}>
      <Avatar user={f.profile} size={48} />
      <Link href={`/profile/${f.profile.username}`} className={styles.personName}>
        <b>{f.profile.fullName}</b>
        <small>@{f.profile.username}</small>
      </Link>
      {isMe && <div className={styles.personActions}>{actions}</div>}
    </div>
  );

  return (
    <section className={styles.panel} aria-label="Soulmates">
      {isMe && requests.length > 0 && (
        <>
          <h2 className={styles.panelTitle}>Soulmate requests ({requests.length})</h2>
          {requests.map((f) =>
            row(
              f,
              <>
                <button type="button" className={styles.btnPrimarySm} onClick={() => respond(f, true)}>
                  Accept
                </button>
                <button type="button" className={styles.btnOutline} onClick={() => respond(f, false)}>
                  Decline
                </button>
              </>,
            ),
          )}
        </>
      )}
      <h2 className={styles.panelTitle}>Soulmates ({friends.length})</h2>
      {friends.length === 0 && <p className={styles.emptySmall}>No Soulmates yet.</p>}
      {friends.map((f) =>
        row(
          f,
          <button type="button" className={styles.btnOutline} onClick={() => unfriend(f)}>
            Remove Soulmate
          </button>,
        ),
      )}
      {isMe && sent.length > 0 && (
        <>
          <h2 className={styles.panelTitle}>Requests you sent</h2>
          {sent.map((f) =>
            row(
              f,
              <button type="button" className={styles.btnOutline} onClick={() => unfriend(f)}>
                Cancel
              </button>,
            ),
          )}
        </>
      )}
    </section>
  );
}
