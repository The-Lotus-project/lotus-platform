import type { ReactNode } from 'react';
import AppShell from '@/components/app/AppShell';
import './app.css';

/** Every signed-in page (Feed, Profile, …) shares the menu, top bar and right column. */
export default function AppLayout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
