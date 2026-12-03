import Link from 'next/link';
import { DonateIcon, LockIcon } from '@/components/app/AppIcons';
import { EmptyState, Notice, PageHeader } from '@/components/ui/States';
import ui from '@/components/ui/ui.module.css';
import styles from './info.module.css';

/**
 * Donations are handed off to a hosted page from an approved payment provider.
 * Set NEXT_PUBLIC_DONATION_URL (for example a Razorpay Payment Page or Stripe Payment Link).
 * LOTUS itself never collects card or bank details.
 */
const DONATION_URL = process.env.NEXT_PUBLIC_DONATION_URL ?? '';

const USES = [
  { title: 'Connect', text: 'Keeping LOTUS free, fast and safe for devotees everywhere.' },
  { title: 'Learn', text: 'Courses, study circles and scripture resources.' },
  { title: 'Practice', text: 'Festival and kirtan live streams, the Vedic Calendar and Daily Activity.' },
  { title: 'Grow', text: 'Seva projects and community programmes.' },
];

export default function DonateView() {
  let host = '';
  try {
    host = DONATION_URL ? new URL(DONATION_URL).host : '';
  } catch {
    host = '';
  }
  const ready = Boolean(host) && DONATION_URL.startsWith('https://');

  return (
    <div className={ui.page}>
      <PageHeader eyebrow="Seva" title="Donate for LOTUS" subtitle="Your support keeps this spiritual community growing." />
      <section className={ui.card}>
        <div className={styles.cards}>
          {USES.map((u) => (
            <div key={u.title} className={styles.use}>
              <b>{u.title}</b>
              <p>{u.text}</p>
            </div>
          ))}
        </div>
      </section>
      <section className={ui.card}>
        {ready ? (
          <div className={ui.stack}>
            <h2 className={ui.h2}>Give securely</h2>
            <p className={ui.prose}>
              You will complete your donation on <b>{host}</b>, our payment provider. LOTUS never sees or stores your card or bank details.
            </p>
            <div className={ui.row}>
              <a href={DONATION_URL} target="_blank" rel="noopener noreferrer" className={ui.btn}>
                <DonateIcon /> Donate on {host}
              </a>
            </div>
            <Notice icon={<LockIcon />}>Check that the address bar shows {host} and a padlock before entering payment details.</Notice>
          </div>
        ) : (
          <EmptyState
            icon={<DonateIcon />}
            title="Online donations are not open yet"
            text="The LOTUS team is setting up a secure payment partner. Thank you for wanting to help. Hare Krishna! 🙏"
            action={{ label: 'Ask the team how to help', href: '/feedback' }}
          />
        )}
      </section>
      <p className={`${ui.hint} ${styles.center}`}>
        Questions about donations? <Link href="/feedback">Send us a message</Link>.
      </p>
    </div>
  );
}
