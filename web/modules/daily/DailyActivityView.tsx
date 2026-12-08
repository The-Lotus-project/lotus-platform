'use client';

import { useEffect, useState } from 'react';
import { DAILY_GOALS, type DailyActivity } from '@/lib/lotus';
import { BookIcon, FlameIcon, HandsIcon } from '@/components/app/AppIcons';
import { DAILY_EVENT } from '@/components/app/DailyActivity';
import { useSession } from '@/components/app/SessionProvider';
import { ErrorState, Loading, PageHeader } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import styles from './daily.module.css';

type Key = keyof typeof DAILY_GOALS;
const ROWS: { key: Key; label: string; unit: string; img: string; max: number; text: string }[] = [
  { key: 'chantRounds', label: 'Chant', unit: 'rounds', img: '/lotus/d1.jpg', max: 64, text: 'Japa rounds of the Hare Krishna maha-mantra.' },
  { key: 'readChapters', label: 'Read', unit: 'chapters', img: '/lotus/d2.jpg', max: 10, text: 'Chapters of Bhagavad-gita, Srimad-Bhagavatam or other scripture.' },
  { key: 'sevaDone', label: 'Seva', unit: 'seva', img: '/lotus/d3.jpg', max: 10, text: 'Acts of devotional service for the temple, community or family.' },
];
const DAYS = 30;

const dayKey = (d: Date) => d.toISOString().slice(0, 10);

/** Daily sadhana: today's Chant / Read / Seva with goals, the chanting streak and the last 30 days. */
export default function DailyActivityView() {
  const { api, notify } = useSession();
  const history = useLoad(() => api.getDailyHistory(DAYS), [api]);
  const [today, setToday] = useState<DailyActivity | null>(null);
  const [saving, setSaving] = useState<Key | null>(null);

  useEffect(() => {
    api.getDailyActivity().then(setToday).catch(() => undefined);
    const onChange = (e: Event) => {
      setToday((e as CustomEvent<DailyActivity>).detail);
      history.reload();
    };
    window.addEventListener(DAILY_EVENT, onChange);
    return () => window.removeEventListener(DAILY_EVENT, onChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api]);

  const change = async (row: (typeof ROWS)[number], delta: number) => {
    if (!today) return;
    const value = Math.max(0, Math.min(row.max, today[row.key] + delta));
    if (value === today[row.key]) return;
    const prev = today;
    const next = { ...today, [row.key]: value };
    setToday(next);
    setSaving(row.key);
    try {
      await api.updateDailyActivity({ [row.key]: value });
      window.dispatchEvent(new CustomEvent(DAILY_EVENT, { detail: next }));
      if (delta > 0 && value === DAILY_GOALS[row.key]) notify(`${row.label} goal complete. Hare Krishna! 🙏`);
    } catch (e) {
      setToday(prev);
      notify(e instanceof Error ? e.message : 'Could not save.', 'error');
    } finally {
      setSaving(null);
    }
  };

  const days = Array.from({ length: DAYS }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (DAYS - 1 - i));
    const key = dayKey(d);
    return history.data?.days.find((x) => x.day === key) ?? { day: key, chantRounds: 0, readChapters: 0, sevaDone: 0 };
  });
  const activeDays = days.filter((d) => d.chantRounds + d.readChapters + d.sevaDone > 0).length;
  const totalRounds = days.reduce((a, d) => a + d.chantRounds, 0);
  const goalDays = days.filter((d) => d.chantRounds >= DAILY_GOALS.chantRounds).length;

  return (
    <div className={ui.page}>
      <PageHeader eyebrow="Practice · Grow" title="Daily Activity" subtitle="Small steady steps: chant, read and serve every day, and watch your sadhana grow." />

      <section className={styles.today} aria-label="Today">
        {ROWS.map((r) => {
          const value = today?.[r.key] ?? 0;
          const goal = DAILY_GOALS[r.key];
          const pct = Math.min(1, value / goal);
          return (
            <article key={r.key} className={ui.card}>
              <div className={styles.rowHead}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={r.img} alt="" className={styles.img} />
                <div>
                  <h2 className={ui.h2}>{r.label}</h2>
                  <p className={ui.small + ' ' + ui.muted}>{r.text}</p>
                </div>
              </div>
              <p className={styles.count}>
                <b>{value}</b> / {goal} {r.unit}
              </p>
              <div className={styles.bar} role="progressbar" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={value} aria-label={`${r.label} progress`}>
                <span style={{ width: `${pct * 100}%` }} />
              </div>
              <div className={styles.controls}>
                <button type="button" className={ui.btnGhost} onClick={() => change(r, -1)} disabled={!today || value === 0 || saving === r.key} aria-label={`Remove one ${r.label}`}>
                  −
                </button>
                <button type="button" className={ui.btn} onClick={() => change(r, 1)} disabled={!today || value >= r.max || saving === r.key} aria-label={`Add one ${r.label}`}>
                  + Add one
                </button>
                {r.key === 'chantRounds' && (
                  <button type="button" className={ui.btnSoft} onClick={() => change(r, 4)} disabled={!today || value >= r.max || saving === r.key}>
                    +4
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </section>

      <section className={ui.card} aria-labelledby="history-title">
        <div className={ui.spread}>
          <h2 id="history-title" className={ui.h2}>
            Last {DAYS} days
          </h2>
        </div>
        {history.loading && <Loading lines={4} />}
        {history.error && <ErrorState message={history.error} onRetry={history.reload} />}
        {history.data && (
          <>
            <div className={styles.stats}>
              <div>
                <FlameIcon aria-hidden />
                <b>{history.data.chantStreak}</b>
                <small>day chanting streak</small>
              </div>
              <div>
                <BookIcon aria-hidden />
                <b>{totalRounds}</b>
                <small>rounds chanted</small>
              </div>
              <div>
                <HandsIcon aria-hidden />
                <b>{goalDays}</b>
                <small>days at 16 rounds</small>
              </div>
              <div>
                <b>{activeDays}</b>
                <small>active days</small>
              </div>
            </div>
            <div className={styles.chart} role="img" aria-label={`Chanting rounds per day for the last ${DAYS} days`}>
              {days.map((d) => (
                <span key={d.day} className={styles.col} title={`${d.day}: ${d.chantRounds} rounds, ${d.readChapters} read, ${d.sevaDone} seva`}>
                  <i style={{ height: `${Math.min(100, (d.chantRounds / DAILY_GOALS.chantRounds) * 100)}%` }} className={d.chantRounds >= DAILY_GOALS.chantRounds ? styles.full : ''} />
                </span>
              ))}
            </div>
            <div className={styles.axis} aria-hidden>
              <span>{new Date(days[0].day).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>
              <span>Today</span>
            </div>
            <table className={styles.table}>
              <caption className={ui.hint}>Most recent first</caption>
              <thead>
                <tr>
                  <th scope="col">Day</th>
                  <th scope="col">Chant</th>
                  <th scope="col">Read</th>
                  <th scope="col">Seva</th>
                </tr>
              </thead>
              <tbody>
                {[...days].reverse().slice(0, 14).map((d) => (
                  <tr key={d.day}>
                    <th scope="row">{new Date(d.day).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</th>
                    <td>{d.chantRounds}</td>
                    <td>{d.readChapters}</td>
                    <td>{d.sevaDone}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>
    </div>
  );
}
