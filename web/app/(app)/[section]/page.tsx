import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import styles from './section.module.css';

/** Menu sections that are planned but not built yet. Each gets a friendly placeholder page. */
const SECTIONS: Record<string, { title: string; text: string }> = {
  notifications: { title: 'Notifications', text: 'Use the bell at the top to see your latest notifications. A full notifications page is coming soon.' },
  messenger: { title: 'Messenger', text: 'Private messages with devotees are coming soon.' },
  'vedic-calendar': { title: 'Vedic Calendar', text: 'Ekadashi, festivals and appearance days will appear here soon.' },
  'lotus-ai': { title: 'Lotus AI', text: 'Your spiritual study companion is coming soon.' },
  donate: { title: 'Donate for LOTUS', text: 'Support the LOTUS community. Online donations are coming soon.' },
  settings: { title: 'Settings', text: 'Account and privacy settings are coming soon. You can edit your profile from the Profile page.' },
  'lotus-vr': { title: 'Lotus VR', text: 'Virtual darshan and temple tours are coming soon.' },
  groups: { title: 'Group', text: 'Group pages are coming soon. Join communities from the right-hand column for now.' },
  reels: { title: 'Reels', text: 'Short devotional videos are coming soon.' },
  marketplace: { title: 'Marketplace', text: 'Malas, books, deity items and clothes will be available here soon.' },
};

export function generateStaticParams() {
  return Object.keys(SECTIONS).map((section) => ({ section }));
}

export async function generateMetadata({ params }: { params: Promise<{ section: string }> }): Promise<Metadata> {
  const { section } = await params;
  return { title: `${SECTIONS[section]?.title ?? 'LOTUS'} – LOTUS` };
}

export default async function SectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const info = SECTIONS[section];
  if (!info) notFound();
  return (
    <section className={styles.box}>
      <span className={styles.badge}>Coming soon</span>
      <h1>{info.title}</h1>
      <p>{info.text}</p>
      <Link href="/feed" className={styles.back}>
        Back to Feed
      </Link>
    </section>
  );
}
