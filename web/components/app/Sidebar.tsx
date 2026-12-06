'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, type ComponentType, type SVGProps } from 'react';
import {
  CalendarIcon,
  MessageSquarePenIcon,
  GearIcon,
  HomeIcon,
  LogoutIcon,
  ShieldIcon,
  SparkIcon,
  UserIcon,
  VrIcon,
} from './AppIcons';
import DailyActivity from './DailyActivity';
import LogoutConfirm from './LogoutConfirm';
import { useT } from './Preferences';
import { useSession } from './SessionProvider';
import styles from './shell.module.css';

type Item = {
  label: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  href?: string;
  /** Paths that also count as this item being "current". */
  match?: (path: string) => boolean;
  badge?: 'notifications' | 'messages';
  action?: 'logout';
};

/**
 * Sidebar order. Notifications and Messenger live only as header icons, and Feedback sits below Lotus VR.
 * The admin item is added just above Settings for administrators. */
const ITEMS: Item[] = [
  { label: 'Feed', Icon: HomeIcon, href: '/feed', match: (p) => p === '/feed' },
  { label: 'Profile', Icon: UserIcon, href: '/profile', match: (p) => p === '/profile' },
  { label: 'Vedic Calendar', Icon: CalendarIcon, href: '/vedic-calendar' },
  { label: 'Lotus AI', Icon: SparkIcon, href: '/lotus-ai' },
  { label: 'Settings', Icon: GearIcon, href: '/settings' },
  { label: 'Lotus VR', Icon: VrIcon, href: '/lotus-vr' },
  { label: 'Feedback', Icon: MessageSquarePenIcon, href: '/feedback' },
  { label: 'Logout', Icon: LogoutIcon, action: 'logout' },
];

/** Shown only to LOTUS administrators (admin_users table), just above Settings. */
const ADMIN_ITEM: Item = { label: 'Admin Panel', Icon: ShieldIcon, href: '/admin', match: (p) => p.startsWith('/admin') };
const withAdmin: Item[] = ITEMS.flatMap((i) => (i.label === 'Settings' ? [ADMIN_ITEM, i] : [i]));

export default function Sidebar({ open, onNavigate }: { open: boolean; onNavigate: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const { api, me, creator, counts, notify } = useSession();
  const [leaving, setLeaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const t = useT();

  const isCurrent = (item: Item) =>
    item.match
      ? item.match(pathname) || (item.href === '/profile' && pathname === `/profile/${me.username}`)
      : pathname === item.href || (!!item.href && pathname.startsWith(`${item.href}/`));

  const logout = async () => {
    setLeaving(true);
    try {
      await api.signOut();
      setConfirming(false);
      onNavigate();
      router.replace('/login');
      router.refresh();
    } catch (e) {
      setLeaving(false);
      notify(e instanceof Error ? e.message : 'Could not log out.', 'error');
    }
  };

  return (
    <aside id="lotus-menu" className={`${styles.sidebar} ${open ? styles.sidebarOpen : ''}`} aria-label={t('Main menu')}>
      <nav className={styles.nav}>
        {(creator?.isAdmin ? withAdmin : ITEMS).map((item) => {
          const badge = item.badge ? counts[item.badge] : 0;
          const content = (
            <>
              <item.Icon className={styles.navIcon} />
              <span>{t(item.label)}</span>
              {badge > 0 && (
                <span className={styles.navBadge} aria-label={`${badge} unread`}>
                  {badge > 99 ? '99+' : badge}
                </span>
              )}
            </>
          );
          return item.href ? (
            <Link
              key={item.label}
              href={item.href}
              className={`${styles.navItem} ${isCurrent(item) ? styles.navItemOn : ''}`}
              aria-current={isCurrent(item) ? 'page' : undefined}
              onClick={onNavigate}
            >
              {content}
            </Link>
          ) : (
            <button key={item.label} type="button" className={styles.navItem} onClick={() => setConfirming(true)} disabled={leaving}>
              {content}
            </button>
          );
        })}
      </nav>
      <hr className={styles.sep} />
      <DailyActivity onNavigate={onNavigate} />
      {confirming && <LogoutConfirm busy={leaving} onCancel={() => setConfirming(false)} onConfirm={logout} />}
    </aside>
  );
}
