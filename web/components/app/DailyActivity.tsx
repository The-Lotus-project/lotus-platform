'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { DAILY_GOALS, type DailyActivity as Daily } from '@/lib/lotus';
import { useSession } from './SessionProvider';
import styles from './shell.module.css';

type Key = keyof typeof DAILY_GOALS;

/** Fired on window whenever today's sadhana changes, so every tracker on screen agrees. */
export const DAILY_EVENT = 'lotus:daily-changed';

const ROWS: { key: Key; label: string; unit: string; img: string }[] = [
  { key: 'chantRounds', label: 'Chant', unit: 'Rounds', img: '/lotus/d1.jpg' },
  { key: 'readChapters', label: 'Read', unit: 'Chapter', img: '/lotus/d2.jpg' },
  { key: 'sevaDone', label: 'Seva', unit: 'Seva', img: '/lotus/d3.jpg' },
];

/** Today's sadhana tracker. Click a ring to add one; right-click or the − button to take one away. */
export default function DailyActivity({ onNavigate }: { onNavigate?: () => void }) {
  const { api, notify } = useSession();
  const [day, setDay] = useState<Daily | null>(null);

  useEffect(() => {
    api.getDailyActivity().then(setDay).catch(() => undefined);
    // Keeps this widget in step with the Daily Activity page.
    const onChange = (e: Event) => setDay((e as CustomEvent<Daily>).detail);
    window.addEventListener(DAILY_EVENT, onChange);
    return () => window.removeEventListener(DAILY_EVENT, onChange);
  }, [api]);

  const change = async (key: Key, delta: number) => {
    if (!day) return;
    const value = Math.max(0, Math.min(DAILY_GOALS[key] * (key === 'chantRounds' ? 4 : 10), day[key] + delta));
    if (value === day[key]) return;
    const prev = day;
    const next = { ...day, [key]: value };
    setDay(next);
    try {
      await api.updateDailyActivity({ [key]: value });
      window.dispatchEvent(new CustomEvent(DAILY_EVENT, { detail: next }));
      if (delta > 0 && value === DAILY_GOALS[key]) notify(`${ROWS.find((r) => r.key === key)?.label} goal complete. Hare Krishna! 🙏`);
    } catch (e) {
      setDay(prev);
      notify(e instanceof Error ? e.message : 'Could not save.', 'error');
    }
  };

  return (
    <section className={styles.daily} aria-label="Daily Activity">
      <h3 className={styles.dailyTitle}>
        <Link href="/daily-activity" onClick={onNavigate} title="See your progress and history">
          Daily Activity
        </Link>
      </h3>
      <div className={styles.ornament} aria-hidden>
        <i />
        <span />
        <i />
      </div>
      {ROWS.map((r) => {
        const value = day?.[r.key] ?? 0;
        const goal = DAILY_GOALS[r.key];
        const pct = Math.min(1, value / goal);
        const C = 2 * Math.PI * 15;
        return (
          <div key={r.key} className={styles.dailyRow}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={r.img} alt="" className={styles.dailyImg} />
            <div className={styles.dailyText}>
              <b>{r.label}</b>
              <small>
                {value}/{goal} {r.unit}
              </small>
            </div>
            <button
              type="button"
              className={styles.ring}
              onClick={() => change(r.key, 1)}
              onContextMenu={(e) => {
                e.preventDefault();
                change(r.key, -1);
              }}
              aria-label={`Add one to ${r.label} (${value} of ${goal})`}
              title="Click to add one · right-click to remove one"
            >
              <svg viewBox="0 0 36 36" width="36" height="36">
                <circle cx="18" cy="18" r="15" fill="none" stroke="#f6d6bd" strokeWidth="2.5" />
                {pct > 0 && <circle
                  cx="18"
                  cy="18"
                  r="15"
                  fill="none"
                  stroke="#f47b20"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeDasharray={`${C * pct} ${C}`}
                  transform="rotate(-90 18 18)"
                />}
                {pct >= 1 && <path d="m12.5 18 3.8 3.8 7.2-7.6" fill="none" stroke="#f47b20" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />}
              </svg>
            </button>
          </div>
        );
      })}
    </section>
  );
}
