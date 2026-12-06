import type { ReactNode } from 'react';
import AppShell from '@/components/app/AppShell';
import './app.css';

// Applies the member's Dark Mode choice (Settings) before the first paint. Constant text, no user input.
const THEME_SCRIPT = `try{document.documentElement.setAttribute('data-theme',localStorage.getItem('lotus-theme')==='dark'?'dark':'light')}catch(e){}`;

/** Every signed-in page (Feed, Profile, …) shares the menu, top bar and right column. */
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      <AppShell>{children}</AppShell>
    </>
  );
}
