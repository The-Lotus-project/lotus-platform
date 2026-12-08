import type { MetadataRoute } from 'next';

/** Lets members install LOTUS on their phone or computer (Settings → Install LOTUS). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'LOTUS – A Spiritual Social Community',
    short_name: 'LOTUS',
    description: 'A calm place to meet people, gain knowledge, practise every day and grow into your best self.',
    start_url: '/feed',
    scope: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#F47B20',
    icons: [
      { src: '/brand/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/brand/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    ],
  };
}
