import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './admin.css';

export const metadata: Metadata = {
  title: { default: 'LOTUS Admin', template: '%s – LOTUS Admin' },
  robots: { index: false, follow: false },
};

// Applies the saved light/dark choice before the first paint (no flash). Constant text, no user input.
const THEME_SCRIPT = `try{var t=localStorage.getItem('lotus-admin-theme');if(t!=='light'&&t!=='dark'){t=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}document.documentElement.setAttribute('data-admin-theme',t)}catch(e){}`;

/** Everything under /admin: the Admin Panel, its sign-in page and the access-denied page. */
export default function AdminRootLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      {children}
    </>
  );
}
