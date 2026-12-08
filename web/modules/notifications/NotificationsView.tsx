'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { timeAgo, type NotificationItem } from '@/lib/lotus';
import { BellIcon, CheckIcon, TrashIcon } from '@/components/app/AppIcons';
import Avatar from '@/components/app/Avatar';
import { useSession } from '@/components/app/SessionProvider';
import { EmptyState, ErrorState, Loading, PageHeader } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import styles from './notifications.module.css';

type Filter = 'all' | 'unread';

/** Full list of the member's notifications with read / unread state. */
export default function NotificationsView() {
  const { api, notify, refreshCounts } = useSession();
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>('all');
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const PAGE = 30;
  const list = useLoad(async () => {
    const page = await api.listNotifications({ limit: PAGE });
    setMore(page.length === PAGE);
    return page;
  }, [api]);

  const loadMore = async () => {
    const last = list.data?.[list.data.length - 1];
    if (!last) return;
    setLoadingMore(true);
    try {
      const page = await api.listNotifications({ before: last.cursor, limit: PAGE });
      list.setData((cur) => [...(cur ?? []), ...page]);
      setMore(page.length === PAGE);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not load more notifications.', 'error');
    } finally {
      setLoadingMore(false);
    }
  };

  const remove = async (n: NotificationItem) => {
    try {
      await api.deleteNotification(n.id);
      list.setData((cur) => cur?.filter((x) => x.id !== n.id) ?? cur);
      if (!n.read) refreshCounts();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not delete the notification.', 'error');
    }
  };
  const items = (list.data ?? []).filter((n) => filter === 'all' || !n.read);
  const unread = (list.data ?? []).filter((n) => !n.read).length;

  const open = async (n: NotificationItem) => {
    if (!n.read) {
      list.setData((cur) => cur?.map((x) => (x.id === n.id ? { ...x, read: true } : x)) ?? cur);
      api.markNotificationRead(n.id).then(refreshCounts).catch(() => undefined);
    }
    router.push(n.postId ? `/feed?post=${n.postId}` : n.link ? n.link : n.actor ? `/profile/${n.actor.username}` : '/feed');
  };

  const markAll = async () => {
    setBusy(true);
    try {
      await api.markNotificationsRead();
      list.setData((cur) => cur?.map((x) => ({ ...x, read: true })) ?? cur);
      refreshCounts();
      notify('All notifications marked as read.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not update notifications.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={ui.page}>
      <PageHeader
        eyebrow="Connect"
        title="Notifications"
        subtitle={unread ? `You have ${unread} unread notification${unread === 1 ? '' : 's'}.` : 'Reactions, comments, Soulmate requests and updates from LOTUS.'}
        actions={
          <button type="button" className={ui.btnGhost} onClick={markAll} disabled={busy || unread === 0}>
            <CheckIcon /> Mark all as read
          </button>
        }
      />
      <section className={ui.card} aria-label="Notification list">
        <div className={ui.tabs} role="tablist" aria-label="Filter notifications">
          {(['all', 'unread'] as Filter[]).map((f) => (
            <button key={f} type="button" role="tab" aria-selected={filter === f} className={`${ui.tab} ${filter === f ? ui.tabOn : ''}`} onClick={() => setFilter(f)}>
              {f === 'all' ? 'All' : `Unread${unread ? ` (${unread})` : ''}`}
            </button>
          ))}
        </div>
        <div className={styles.list}>
          {list.loading && <Loading label="Loading notifications" />}
          {list.error && <ErrorState message={list.error} onRetry={list.reload} />}
          {!list.loading && !list.error && items.length === 0 && (
            <EmptyState
              icon={<BellIcon />}
              title={filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
              text={filter === 'unread' ? 'You are all caught up. Hare Krishna! 🙏' : 'When devotees react, comment or send you a Soulmate request, it will show here.'}
            />
          )}
          {!list.loading &&
            items.map((n) => (
              <div key={n.id} className={styles.itemRow}>
              <button type="button" className={`${styles.item} ${n.read ? '' : styles.unread}`} onClick={() => open(n)}>
                {n.actor ? (
                  <Avatar user={n.actor} size={48} link={false} />
                ) : (
                  <span className={styles.system} aria-hidden>
                    <BellIcon />
                  </span>
                )}
                <span className={styles.text}>
                  <span>
                    {n.actor ? (
                      <>
                        <b>{n.actor.fullName}</b> {n.text}
                      </>
                    ) : (
                      <>
                        <b>LOTUS</b> {n.text}
                      </>
                    )}
                  </span>
                  <small>{timeAgo(n.createdAt)}</small>
                </span>
                {!n.read && <span className={styles.dot} aria-label="Unread" />}
              </button>
              <button type="button" className={styles.remove} onClick={() => remove(n)} aria-label="Delete notification" title="Delete">
                <TrashIcon />
              </button>
              </div>
            ))}
          {!list.loading && !list.error && more && (list.data?.length ?? 0) > 0 && (
            <p style={{ textAlign: 'center', padding: '1.2rem 0' }}>
              <button type="button" className={ui.btnGhost} onClick={loadMore} disabled={loadingMore}>
                {loadingMore ? 'Loading…' : 'Load older notifications'}
              </button>
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
