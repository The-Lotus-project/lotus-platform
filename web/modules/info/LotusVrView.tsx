import Link from 'next/link';
import { CalendarIcon, ReelsIcon, VrIcon } from '@/components/app/AppIcons';
import { PageHeader } from '@/components/ui/States';
import ui from '@/components/ui/ui.module.css';
import styles from './info.module.css';

/** Lotus VR is planned, not live. This page says so and points to what members can use today. */
export default function LotusVrView() {
  return (
    <div className={ui.page}>
      <PageHeader eyebrow="Coming later" title="Lotus VR" subtitle="Virtual darshan and temple tours, planned for a future version of LOTUS." />
      <section className={`${ui.card} ${styles.vr}`}>
        <span className={ui.stateIcon} aria-hidden>
          <VrIcon />
        </span>
        <h2 className={ui.h2}>Not available yet</h2>
        <p className={ui.prose}>
          Lotus VR is not live. There are no virtual tours to join at the moment, and nothing on this page needs a headset. We will announce it in your notifications when it opens.
        </p>
      </section>
      <section className={ui.card}>
        <h2 className={ui.h2}>What you can do today</h2>
        <div className={styles.cards} style={{ marginTop: '1.4rem' }}>
          <Link href="/vedic-calendar" className={styles.use}>
            <CalendarIcon />
            <b>Vedic Calendar</b>
            <p>Festivals, Ekadashis and live programmes from holy places.</p>
          </Link>
          <Link href="/reels" className={styles.use}>
            <ReelsIcon />
            <b>Reels</b>
            <p>Short darshan, kirtan and class videos from the community.</p>
          </Link>
          <Link href="/feedback" className={styles.use}>
            <VrIcon />
            <b>Shape Lotus VR</b>
            <p>Tell us which temples and experiences you would like to visit.</p>
          </Link>
        </div>
      </section>
    </div>
  );
}
