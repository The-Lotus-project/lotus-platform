import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import TermsProvider from '@/components/TermsProvider';
import DesktopModeKeeper from '@/components/desktop/DesktopModeKeeper';
import { DESKTOP_SITE_BOOT_SCRIPT } from '@/lib/desktopMode';
import './globals.css';

const inter = Inter({ subsets: ['latin'], display: 'swap' });

export const metadata: Metadata = {
  title: 'LOTUS – A Spiritual Social Media Platform',
  description: 'A calm place to meet people, gain knowledge, practise every day and grow into your best self.',
  applicationName: 'LOTUS',
  // Installable LOTUS: app icons and iPhone/iPad "Add to Home Screen" (see app/manifest.ts).
  icons: {
    icon: [
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: { capable: true, title: 'LOTUS', statusBarStyle: 'default' },
  formatDetection: { telephone: false },
  // Older iPhones/iPads (before iOS 16.4) read only this tag to open LOTUS full-screen from the home screen.
  other: { 'apple-mobile-web-app-capable': 'yes' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#F47B20',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={inter.className}>
        {/* The browser's "Desktop site" option: applied before the first paint (see lib/desktopMode.ts). */}
        <script dangerouslySetInnerHTML={{ __html: DESKTOP_SITE_BOOT_SCRIPT }} />
        <DesktopModeKeeper />
        <TermsProvider>{children}</TermsProvider>
      </body>
    </html>
  );
}
