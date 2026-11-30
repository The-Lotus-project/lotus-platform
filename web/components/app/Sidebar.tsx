'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ComponentType, type SVGProps } from 'react';
import { LotusMark } from '@/components/Icons';
import { MessageSquarePen } from 'lucide-react';
import { useTerms } from '@/components/TermsProvider';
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
  action?: 'terms' | 'logout';
};

/** Order agreed in the design: Lotus AI and Donate sit under Privacy & Policy. */
const ITEMS: Item[] = [
  { label: 'Feed', Icon: HomeIcon, href: '/feed', match: (p) => p === '/feed' },
  { label: 'Profile', Icon: UserIcon, href: '/profile', match: (p) => p === '/profile' },
  { label: 'Vedic Calendar', Icon: CalendarIcon, href: '/vedic-calendar' },
  { label: 'Lotus AI', Icon: SparkIcon, href: '/lotus-ai' },
  { label: 'Donate for LOTUS', Icon: DonateIcon, href: '/donate' },
  { label: 'Feedback', Icon: MessageSquarePenIcon, action: 'feedback' },
  { label: 'Settings', Icon: GearIcon, href: '/settings' },
  { label: 'Lotus VR', Icon: VrIcon, href: '/lotus-vr' },
  { label: 'Logout', Icon: LogoutIcon, action: 'logout' },
];

export default function Sidebar({ open, onNavigate }: { open: boolean; onNavigate: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const { api, me } = useSession();
  const { openTerms } = useTerms();
  const [counts, setCounts] = useState({ notifications: 0, messages: 0 });

  useEffect(() => {
    api.getUnreadCounts().then(setCounts).catch(() => undefined);
  }, [api, pathname]);

  const isCurrent = (item: Item) =>
    item.match ? item.match(pathname) || (item.href === '/profile' && pathname === `/profile/${me.username}`) : pathname === item.href;

  const onAction = async (action: Item['action']) => {
    onNavigate();
    if (action === 'terms') openTerms('privacy');
    if (action === 'logout') {
      await api.signOut();
      router.replace('/login');
      router.refresh();
    }
  };

  return (
    <aside className={`${styles.sidebar} ${open ? styles.sidebarOpen : ''}`} aria-label="Main menu">
      <Link href="/feed" className={styles.brand} onClick={onNavigate}>
        <LotusMark className={styles.brandMark} />
        <b>LOTUS</b>
        <small>
          A Spiritual Social Community
        </small>
      </Link>
      <hr className={styles.sep} />
      <nav className={styles.nav}>
        {ITEMS.map((item) => {
          const badge = item.badge ? counts[item.badge] : 0;
          const content = (
            <>
              <item.Icon className={styles.navIcon} />
              <span>{item.label}</span>
              {badge > 0 && <span className={styles.navBadge}>{badge > 99 ? '99+' : badge}</span>}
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
            <button key={item.label} type="button" className={styles.navItem} onClick={() => onAction(item.action)}>
              {content}
            </button>
          );
        })}
      </nav>
      <hr className={styles.sep} />
      <DailyActivity />
    </aside>
  );
}
