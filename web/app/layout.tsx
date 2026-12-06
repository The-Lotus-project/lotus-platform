import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import TermsProvider from '@/components/TermsProvider';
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
        <TermsProvider>{children}</TermsProvider>
      </body>
    </html>
  );
}
