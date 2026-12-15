import type { MetadataRoute } from 'next';

/**
 * Installable LOTUS (served at /manifest.webmanifest). Browsers use it to install
 * LOTUS as an app on Windows, macOS, Android, iPhone and iPad (Settings → Install LOTUS).
 * Icons are made from the LOTUS pictorial mark (public/icons/).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    // A fixed id keeps installed copies the same app if start_url ever changes.
    id: '/',
    name: 'LOTUS',
    short_name: 'LOTUS',
    description: 'LOTUS – A Spiritual Social Media Platform. A calm place to meet people, gain knowledge, practise every day and grow into your best self.',
    lang: 'en',
    dir: 'ltr',
    // Signed-in members land on their Feed; visitors are sent to Login as usual.
    start_url: '/feed',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    orientation: 'any',
    background_color: '#ffffff',
    theme_color: '#F47B20',
    categories: ['social', 'lifestyle'],
    // Future Android/iOS store apps are separate; the browser must not push them instead.
    prefer_related_applications: false,
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
