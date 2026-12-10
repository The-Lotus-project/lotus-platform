import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import TermsProvider from '@/components/TermsProvider';
import DesktopModeKeeper from '@/components/desktop/DesktopModeKeeper';
import { DESKTOP_MODE_BOOT_SCRIPT } from '@/lib/desktopMode';
import './globals.css';

const inter = Inter({ subsets: ['latin'], display: 'swap' });

export const metadata: Metadata = {
  title: 'LOTUS – A Spiritual Social Community',
  description: 'A calm place to meet people, gain knowledge, practise every day and grow into your best self.',
  icons: { apple: '/brand/icon-192.png' },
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
        {/* Desktop Mode: applied before the first paint (see lib/desktopMode.ts). */}
        <script dangerouslySetInnerHTML={{ __html: DESKTOP_MODE_BOOT_SCRIPT }} />
        <DesktopModeKeeper />
        <TermsProvider>{children}</TermsProvider>
      </body>
    </html>
  );
}
