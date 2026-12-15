'use client';

import Link from 'next/link';
import ui from '@/components/ui/ui.module.css';
import panel from './panel.module.css';

const ASSETS: { src: string; name: string; used: string; dark?: boolean }[] = [
  { src: '/brand/lotus-combo-mark.png', name: 'Combo Mark', used: 'Landing, Login and Sign-up pages, About LOTUS' },
  { src: '/brand/lotus-logo-mark.png', name: 'Pictorial Mark', used: 'Main website header (all member pages)' },
  { src: '/brand/lotus-wordmark.png', name: 'Wordmark', used: 'Not in use (kept for later)' },
  { src: '/brand/lotus-admin-icon-512.png', name: 'LOTUS icon (pictorial mark)', used: 'Admin Panel logo, Admin sign-in, Website OFF / Maintenance screen', dark: true },
  { src: '/brand/icon-512.png', name: 'App icon', used: 'Installed app (phone home screen) and browser tab' },
];

const PAGES: { label: string; where: string; href?: string }[] = [
  { label: 'Landing page', where: 'Get Started page with the Combo Mark, “A spiritual social community”, Login and Sign up.', href: '/' },
  { label: 'Homepage content (feed)', where: 'Posts from members and Content Creators; right sidebar from Advertisement & Promotion.', href: '/feed' },
  { label: 'Navigation menu', where: 'Left menu and header tabs (Feeds, Communities, Reels, Marketplace). Fixed in the website code.' },
  { label: 'Footer and static pages', where: 'About LOTUS, Terms & Conditions, Privacy Policy.', href: '/terms' },
  { label: 'Theme', where: 'LOTUS orange on the website, LOTUS Green in the Admin Panel. Light and Dark Mode are chosen by each member in Settings. On a phone, the browser’s own Desktop site option shows the full desktop layout.' },
];

/**
 * Website & Appearance (section 6). Shows the approved brand files exactly as the website
 * serves them, and where each part of the look is managed.
 */
export default function AppearanceView() {
  return (
    <div className={panel.page}>
      <header className={panel.pageHead}>
        <div>
          <h1>Website & Appearance</h1>
          <p>The approved LOTUS logos and where each one appears, the theme, and the website&apos;s fixed pages.</p>
        </div>
      </header>

      <section className={panel.card} aria-labelledby="logos">
        <h2 id="logos" className={panel.cardTitle}>
          Logo management
        </h2>
        <div className={panel.brandTiles}>
          {ASSETS.map((a) => (
            <div key={a.src} className={panel.brandTile}>
              <figure style={a.dark ? { background: '#0f2e1d' } : undefined}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={a.src} alt={a.name} />
              </figure>
              <b>{a.name}</b>
              <span className={ui.muted}>{a.used}</span>
              <a href={a.src} download className={panel.alertLink}>
                Download
              </a>
            </div>
          ))}
        </div>
        <p className={ui.hint} style={{ marginTop: '1.2rem' }}>
          Logos are part of the website itself, so they load instantly and can never be changed by accident. To replace one, send the new file and it is updated with a reviewed website update.
        </p>
      </section>

      <section className={panel.card} aria-labelledby="pages">
        <h2 id="pages" className={panel.cardTitle}>
          Pages, navigation and theme
        </h2>
        <div className={panel.settingRows}>
          {PAGES.map((p) => (
            <div key={p.label} className={panel.settingRow}>
              <span>{p.label}</span>
              <span>
                {p.where} {p.href && <Link href={p.href}>Open</Link>}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
