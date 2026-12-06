'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ComponentType, type ReactNode, type SVGProps } from 'react';
import {
  ArrowLeftIcon,
  ChartIcon,
  CheckCircleIcon,
  ClockIcon,
  CloseIcon,
  FlagIcon,
  GearIcon,
  GlobeIcon,
  LogoutIcon,
  MenuIcon,
  UsersIcon,
} from '@/components/app/AppIcons';
import Avatar from '@/components/app/Avatar';
import SessionProvider, { useSession } from '@/components/app/SessionProvider';
import { ADMIN_ROLE_LABELS, type AdminRole } from '@/lib/lotus';
import { getSupabase } from '@/lib/supabase/client';
import styles from './adminShell.module.css';

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

/** The Admin Panel sections. Nothing else is listed (no empty or future modules). */
export const ADMIN_NAV: { href: string; label: string; Icon: Icon }[] = [
  { href: '/admin', label: 'Dashboard', Icon: ChartIcon },
  { href: '/admin/members', label: 'Members', Icon: UsersIcon },
  { href: '/admin/content', label: 'Content', Icon: FlagIcon },
  { href: '/admin/creator-applications', label: 'Creator Applications', Icon: CheckCircleIcon },
  { href: '/admin/right-sidebar', label: 'Right Sidebar', Icon: GlobeIcon },
  { href: '/admin/settings', label: 'Website Settings', Icon: GearIcon },
  { href: '/admin/audit-logs', label: 'Audit Logs', Icon: ClockIcon },
];

const isOn = (href: string, path: string) => (href === '/admin' ? path === '/admin' : path === href || path.startsWith(`${href}/`));

/** The signed-in administrator's role, as checked on the server for this page. */
const RoleCtx = createContext<AdminRole>('admin');
export const useAdminRole = () => useContext(RoleCtx);

export function LotusMarkGreen({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 120 120" role="img" aria-label="LOTUS logo">
      <circle cx="60" cy="60" r="60" fill="#dcfce7" />
      <circle cx="60" cy="60" r="50" fill="#15803d" />
      <g fill="#fff" stroke="#15803d" strokeWidth="2" strokeLinejoin="round">
        <path d="M57 75c-13 1-26-4-32-14 13-3 25 3 32 14z" />
        <path d="M63 75c13 1 26-4 32-14-13-3-25 3-32 14z" />
        <path d="M58 74c-12-4-20-14-20-29 11 4 18 14 20 29z" />
        <path d="M62 74c12-4 20-14 20-29-11 4-18 14-20 29z" />
        <path d="M60 30c9 10 11 25 0 44-11-19-9-34 0-44z" />
      </g>
      <path d="M60 80l3.5 4.5-3.5 4.5-3.5-4.5z" fill="#fff" />
    </svg>
  );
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
  const current = ADMIN_NAV.find((n) => isOn(n.href, pathname));

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const signOut = async () => {
    await getSupabase().auth.signOut().catch(() => undefined);
    router.replace('/admin/login');
    router.refresh();
  };

  return (
    <>
      <aside id="admin-menu" className={`${styles.side} ${open ? styles.sideOpen : ''}`} aria-label="Admin Panel">
        <div className={styles.brand}>
          <LotusMarkGreen className={styles.brandMark} />
          <span className={styles.brandText}>
            <b>LOTUS</b>
            <small>Admin Panel</small>
          </span>
          <button type="button" className={styles.closeBtn} onClick={() => setOpen(false)} aria-label="Close menu">
            <CloseIcon />
          </button>
        </div>
        <nav className={styles.nav} aria-label="Admin sections">
          {ADMIN_NAV.map(({ href, label, Icon }) => {
            const on = isOn(href, pathname);
            return (
              <Link key={href} href={href} className={`${styles.navItem} ${on ? styles.navOn : ''}`} aria-current={on ? 'page' : undefined} title={label}>
                <Icon className={styles.navIcon} />
                <span className={styles.navLabel}>{label}</span>
              </Link>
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
          <p className={styles.topTitle}>{current?.label ?? 'Admin Panel'}</p>
          <ThemeToggle />
          <span className={`${styles.role} ${role === 'super_admin' ? styles.roleSuper : ''}`}>{ADMIN_ROLE_LABELS[role]}</span>
          <span className={styles.me}>
            <Avatar user={me} size={34} link={false} />
            <span className={styles.meName}>{me.fullName}</span>
          </span>
        </header>
        <main id="admin-main" className={styles.content} tabIndex={-1}>
          {children}
        </main>
      </div>
    </>
  );
}
