'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ComponentType, type ReactNode, type SVGProps } from 'react';
import {
  ArrowLeftIcon,
  BarsIcon,
  ChartIcon,
  ChatIcon,
  ClockIcon,
  CloseIcon,
  DatabaseIcon,
  FlagIcon,
  GearIcon,
  LogoutIcon,
  MegaphoneIcon,
  MenuIcon,
  PaletteIcon,
  PowerIcon,
  RupeeIcon,
  ServerIcon,
  ShieldIcon,
  TeamIcon,
  UsersIcon,
} from '@/components/app/AppIcons';
import Avatar from '@/components/app/Avatar';
import BackButton, { useBackTrail } from '@/components/app/BackButton';
import LotusAdminIcon from '@/components/LotusAdminIcon';
import SessionProvider, { useSession } from '@/components/app/SessionProvider';
import { ADMIN_ROLE_LABELS, type AdminRole } from '@/lib/lotus';
import { lockAdminPanel } from '@/lib/adminLock';
import styles from './adminShell.module.css';

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

/**
 * The Admin Panel sections from the LOTUS master spec (in the spec's order).
 * Each opens a working page with real data; sub-pages sit under their section.
 */
export const ADMIN_NAV: { href: string; label: string; Icon: Icon; sub?: { href: string; label: string }[] }[] = [
  { href: '/admin', label: 'Dashboard', Icon: ChartIcon },
  { href: '/admin/members', label: 'Member Management', Icon: UsersIcon, sub: [{ href: '/admin/creator-applications', label: 'Creator Applications' }] },
  { href: '/admin/content', label: 'Content Management', Icon: FlagIcon },
  { href: '/admin/communities', label: 'Community Management', Icon: TeamIcon },
  { href: '/admin/right-sidebar', label: 'Advertisement & Promotion', Icon: MegaphoneIcon },
  { href: '/admin/appearance', label: 'Website & Appearance', Icon: PaletteIcon },
  { href: '/admin/settings', label: 'Website Settings', Icon: GearIcon },
  { href: '/admin/security', label: 'Security & Access Control', Icon: ShieldIcon },
  { href: '/admin/database', label: 'Database & Backup', Icon: DatabaseIcon },
  { href: '/admin/system', label: 'System & Infrastructure', Icon: ServerIcon },
  { href: '/admin/reports', label: 'Reports & Analytics', Icon: BarsIcon },
  { href: '/admin/support', label: 'Support & Communication', Icon: ChatIcon },
  { href: '/admin/audit-logs', label: 'Activity & Audit Logs', Icon: ClockIcon },
  { href: '/admin/maintenance', label: 'Main Switch & Maintenance', Icon: PowerIcon },
  { href: '/admin/revenue', label: 'Revenue & Monetization', Icon: RupeeIcon },
];

/** Every page title, sub-pages included (for the top bar). */
const ALL_PAGES = [
  ...ADMIN_NAV.flatMap((n) => [n, ...(n.sub ?? [])]),
  { href: '/admin/profile', label: 'My Admin Profile' },
];

const isOn = (href: string, path: string) => (href === '/admin' ? path === '/admin' : path === href || path.startsWith(`${href}/`));

/** The signed-in administrator's role, as checked on the server for this page. */
const RoleCtx = createContext<AdminRole>('admin');
export const useAdminRole = () => useContext(RoleCtx);

/** Admin Panel logo: SPS's designated LOTUS icon. */
export function LotusAdminMark({ className }: { className?: string }) {
  return <LotusAdminIcon className={className} size={192} />;
}

const SunIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden {...p}>
    <circle cx="12" cy="12" r="4.2" />
    <path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6" />
  </svg>
);
const MoonIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round" aria-hidden {...p}>
    <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z" />
  </svg>
);

type Theme = 'light' | 'dark';

function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>('light');
  useEffect(() => {
    setTheme(document.documentElement.getAttribute('data-admin-theme') === 'dark' ? 'dark' : 'light');
  }, []);
  const toggle = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-admin-theme', next);
    try {
      localStorage.setItem('lotus-admin-theme', next);
    } catch {
      /* private mode: the choice lasts for this visit */
    }
    setTheme(next);
  };
  return [theme, toggle];
}

export function ThemeToggle({ className }: { className?: string }) {
  const [theme, toggle] = useTheme();
  const dark = theme === 'dark';
  return (
    <button type="button" className={className ?? styles.iconBtn} onClick={toggle} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} title={dark ? 'Light mode' : 'Dark mode'}>
      {dark ? <SunIcon /> : <MoonIcon />}
    </button>
  );
}

/** Admin Panel frame: dark sidebar (icon rail on tablets, drawer on phones), top bar, page. */
export default function AdminShell({ role, children }: { role: AdminRole; children: ReactNode }) {
  return (
    <div data-lotus-admin className={styles.shell}>
      <a href="#admin-main" className={styles.skip}>
        Skip to content
      </a>
      <SessionProvider>
        <RoleCtx.Provider value={role}>
          <Frame role={role}>{children}</Frame>
        </RoleCtx.Provider>
      </SessionProvider>
    </div>
  );
}

function Frame({ role, children }: { role: AdminRole; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { me } = useSession();
  const [open, setOpen] = useState(false);
  const current = [...ALL_PAGES].sort((a, b) => b.href.length - a.href.length).find((n) => isOn(n.href, pathname));
  useBackTrail();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  // 15 Dec: closes only the Admin Panel (after a confirmation). The member stays signed in to LOTUS;
  // the panel asks for the password again next time (lib/adminLock.ts).
  const signOut = () => {
    if (!window.confirm('Sign out of the Admin Panel? You will stay signed in to LOTUS.')) return;
    lockAdminPanel();
    router.replace('/feed');
    router.refresh();
  };

  return (
    <>
      <aside id="admin-menu" className={`${styles.side} ${open ? styles.sideOpen : ''}`} aria-label="Admin Panel">
        <div className={styles.brand}>
          <LotusAdminMark className={styles.brandMark} />
          <span className={styles.brandText}>
            <b>LOTUS</b>
            <small>Admin Panel</small>
          </span>
          <button type="button" className={styles.closeBtn} onClick={() => setOpen(false)} aria-label="Close menu">
            <CloseIcon />
          </button>
        </div>
        <nav className={styles.nav} aria-label="Admin sections">
          {ADMIN_NAV.map(({ href, label, Icon, sub }) => {
            const subOn = sub?.some((x) => isOn(x.href, pathname)) ?? false;
            const on = isOn(href, pathname) && !subOn;
            return (
              <div key={href} className={styles.navGroup}>
                <Link href={href} className={`${styles.navItem} ${on ? styles.navOn : ''}`} aria-current={on ? 'page' : undefined} title={label}>
                  <Icon className={styles.navIcon} />
                  <span className={styles.navLabel}>
                    {label}
                  </span>
                </Link>
                {sub?.map((x) => {
                  const xOn = isOn(x.href, pathname);
                  return (
                    <Link key={x.href} href={x.href} className={`${styles.navItem} ${styles.navSub} ${xOn ? styles.navOn : ''}`} aria-current={xOn ? 'page' : undefined} title={x.label}>
                      <span className={styles.navLabel}>{x.label}</span>
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </nav>
        <div className={styles.sideFoot}>
          <Link href="/feed" className={styles.navItem} title="Back to LOTUS">
            <ArrowLeftIcon className={styles.navIcon} />
            <span className={styles.navLabel}>Back to LOTUS</span>
          </Link>
          <button type="button" className={styles.navItem} onClick={signOut} title="Sign out">
            <LogoutIcon className={styles.navIcon} />
            <span className={styles.navLabel}>Sign out</span>
          </button>
        </div>
      </aside>
      {open && <button type="button" className={styles.scrim} aria-label="Close menu" onClick={() => setOpen(false)} />}

      <div className={styles.main}>
        <header className={styles.top}>
          <button type="button" className={`${styles.iconBtn} ${styles.menuBtn}`} onClick={() => setOpen(true)} aria-label="Open menu" aria-controls="admin-menu" aria-expanded={open}>
            <MenuIcon />
          </button>
          {pathname !== '/admin' && <BackButton className={styles.iconBtn} fallback="/admin" iconOnly />}
          <p className={styles.topTitle}>{current?.label ?? 'Admin Panel'}</p>
          <ThemeToggle />
          <span className={`${styles.role} ${role === 'super_admin' ? styles.roleSuper : ''}`}>{ADMIN_ROLE_LABELS[role]}</span>
          <Link
            href="/admin/profile"
            className={`${styles.me} ${isOn('/admin/profile', pathname) ? styles.meOn : ''}`}
            title="My Admin Profile"
            aria-label={`My Admin Profile${me.fullName ? `: ${me.fullName}` : ''}`}
            aria-current={isOn('/admin/profile', pathname) ? 'page' : undefined}
          >
            <Avatar user={me} size={34} link={false} />
            <span className={styles.meName}>{me.fullName}</span>
          </Link>
        </header>
        <main id="admin-main" className={styles.content} tabIndex={-1}>
          {children}
        </main>
      </div>
    </>
  );
}
