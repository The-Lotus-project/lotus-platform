'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, type ComponentType, type SVGProps } from 'react';
import {
  BellIcon,
  CalendarIcon,
  ChatIcon,
  DonateIcon,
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

/** Order from the Newsfeed / Profile designs. The admin item is added just above Settings for administrators. */
const ITEMS: Item[] = [
  { label: 'Newsfeeds', Icon: HomeIcon, href: '/feed', match: (p) => p === '/feed' },
  { label: 'Profile', Icon: UserIcon, href: '/profile', match: (p) => p === '/profile' },
  { label: 'Notification', Icon: BellIcon, href: '/notifications', badge: 'notifications' },
  { label: 'Messenger', Icon: ChatIcon, href: '/messenger', badge: 'messages' },
  { label: 'Vedic Calendar', Icon: CalendarIcon, href: '/vedic-calendar' },
  { label: 'Feedback', Icon: MessageSquarePenIcon, href: '/feedback' },
  { label: 'Lotus AI', Icon: SparkIcon, href: '/lotus-ai' },
  { label: 'Donate for LOTUS', Icon: DonateIcon, href: '/donate' },
  { label: 'Settings', Icon: GearIcon, href: '/settings' },
  { label: 'Lotus VR', Icon: VrIcon, href: '/lotus-vr' },
  { label: 'Logout', Icon: LogoutIcon, action: 'logout' },
];

/** Shown only to LOTUS administrators (admin_users table), just above Settings. */
const ADMIN_ITEM: Item = { label: 'Admin Dashboard', Icon: ShieldIcon, href: '/admin', match: (p) => p.startsWith('/admin') };
const withAdmin: Item[] = ITEMS.flatMap((i) => (i.label === 'Settings' ? [ADMIN_ITEM, i] : [i]));

export default function Sidebar({ open, onNavigate }: { open: boolean; onNavigate: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const { api, me, creator, counts, notify } = useSession();
  const [leaving, setLeaving] = useState(false);

  const isCurrent = (item: Item) =>
    item.match
      ? item.match(pathname) || (item.href === '/profile' && pathname === `/profile/${me.username}`)
      : pathname === item.href || (!!item.href && pathname.startsWith(`${item.href}/`));

  const logout = async () => {
    onNavigate();
    setLeaving(true);
    try {
      await api.signOut();
      router.replace('/login');
      router.refresh();
    } catch (e) {
      setLeaving(false);
      notify(e instanceof Error ? e.message : 'Could not log out.', 'error');
    }
  };

  return (
    <aside id="lotus-menu" className={`${styles.sidebar} ${open ? styles.sidebarOpen : ''}`} aria-label="Main menu">
      <nav className={styles.nav}>
        {(creator?.isAdmin ? withAdmin : ITEMS).map((item) => {
          const badge = item.badge ? counts[item.badge] : 0;
          const content = (
            <>
              <item.Icon className={styles.navIcon} />
              <span>{item.label}</span>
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
            <button key={item.label} type="button" className={styles.navItem} onClick={logout} disabled={leaving}>
              {content}
            </button>
          );
        })}
      </nav>
      <hr className={styles.sep} />
      <DailyActivity onNavigate={onNavigate} />
    </aside>
  );
}
