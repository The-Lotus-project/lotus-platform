'use client';

import { ViewableImage } from '@/components/media/MediaViewer';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import type { CalendarEvent } from '@/lib/lotus';
import { CalendarIcon, ChevronIcon, ChevronLeftIcon, ClockIcon, PenIcon, PinIcon, PlusIcon, TrashIcon } from '@/components/app/AppIcons';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import { EmptyState, ErrorState, Loading, PageHeader } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import EventFormModal from './EventFormModal';
import EventRsvpBar from './EventRsvpBar';
import styles from './calendar.module.css';

const TZ = 'Asia/Kolkata';
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** "YYYY-MM-DD" of an instant, in India time (the calendar's reference zone). */
const istDay = (iso: string) => new Date(new Date(iso).getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);
const todayKey = () => istDay(new Date().toISOString());
const pad = (n: number) => String(n).padStart(2, '0');

type View = 'month' | 'list';

/** Vedic Calendar: month grid and list of festivals, Ekadashis and events, with details. Admins can add and edit. */
export default function CalendarView() {
  const { api, notify, creator } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const openId = params.get('event');
  const now = todayKey();
  const [year, setYear] = useState(Number(now.slice(0, 4)));
  const [month, setMonth] = useState(Number(now.slice(5, 7)) - 1);
  const [selected, setSelected] = useState(now);
  const [view, setView] = useState<View>('month');
  const [form, setForm] = useState<{ event?: CalendarEvent } | null>(null);
  const isAdmin = Boolean(creator?.isAdmin);

  // Range: whole month in India time (list view: next 12 months).
  const [from, to] = useMemo(() => {
    if (view === 'list') {
      const start = new Date(`${now}T00:00:00+05:30`);
      const end = new Date(start);
      end.setFullYear(end.getFullYear() + 1);
      return [start.toISOString(), end.toISOString()];
    }
    const start = new Date(`${year}-${pad(month + 1)}-01T00:00:00+05:30`);
    const end = new Date(`${month === 11 ? year + 1 : year}-${pad(month === 11 ? 1 : month + 2)}-01T00:00:00+05:30`);
    return [start.toISOString(), end.toISOString()];
  }, [view, year, month, now]);

  const events = useLoad(() => api.listEventsBetween(from, to), [api, from, to]);
  const opened = useLoad(() => (openId ? api.getEvent(openId) : Promise.resolve(null)), [api, openId]);

  const byDay = useMemo(() => {
    const m = new Map<string, CalendarEvent[]>();
    for (const e of events.data ?? []) {
      const k = istDay(e.startsAt);
      m.set(k, [...(m.get(k) ?? []), e]);
    }
    return m;
  }, [events.data]);

  const cells = useMemo(() => {
    const first = new Date(Date.UTC(year, month, 1)).getUTCDay();
    const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return [...Array<null>(first).fill(null), ...Array.from({ length: days }, (_, i) => `${year}-${pad(month + 1)}-${pad(i + 1)}`)];
  }, [year, month]);

  const move = (delta: number) => {
    const d = new Date(Date.UTC(year, month + delta, 1));
    setYear(d.getUTCFullYear());
    setMonth(d.getUTCMonth());
    setSelected(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-01`);
  };
  const goToday = () => {
    setYear(Number(now.slice(0, 4)));
    setMonth(Number(now.slice(5, 7)) - 1);
    setSelected(now);
  };
  const openEvent = (id: string | null) => router.replace(id ? `${pathname}?event=${id}` : pathname, { scroll: false });

  const remove = async (e: CalendarEvent) => {
    if (!window.confirm(`Delete “${e.title}”?`)) return;
    try {
      await api.deleteEvent(e.id);
      events.setData((cur) => cur?.filter((x) => x.id !== e.id) ?? cur);
      openEvent(null);
      notify('Event deleted.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete.', 'error');
    }
  };

  const monthLabel = new Date(Date.UTC(year, month, 1)).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const dayEvents = byDay.get(selected) ?? [];
  const selectedLabel = new Date(`${selected}T12:00:00Z`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

  return (
    <div className={ui.page}>
      <PageHeader
        eyebrow="Practice"
        title="Vedic Calendar"
        subtitle="Ekadashis, festivals, appearance days and community events. Times are India Standard Time."
        actions={
          isAdmin && (
            <button type="button" className={ui.btn} onClick={() => setForm({})}>
              <PlusIcon /> Add event
            </button>
          )
        }
      />

      <section className={ui.card}>
        <div className={styles.toolbar}>
          <div className={ui.tabs} role="tablist" aria-label="Calendar view">
            {(['month', 'list'] as View[]).map((v) => (
              <button key={v} type="button" role="tab" aria-selected={view === v} className={`${ui.tab} ${view === v ? ui.tabOn : ''}`} onClick={() => setView(v)}>
                {v === 'month' ? 'Month' : 'Upcoming'}
              </button>
            ))}
          </div>
          {view === 'month' && (
            <div className={styles.monthNav}>
              <button type="button" className={ui.iconBtn} onClick={() => move(-1)} aria-label="Previous month">
                <ChevronLeftIcon />
              </button>
              <h2 className={styles.monthLabel} aria-live="polite">
                {monthLabel}
              </h2>
              <button type="button" className={ui.iconBtn} onClick={() => move(1)} aria-label="Next month">
                <ChevronIcon />
              </button>
              <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={goToday}>
                Today
              </button>
            </div>
          )}
        </div>

        {events.error && <ErrorState message={events.error} onRetry={events.reload} />}

        {view === 'month' && !events.error && (
          <div className={styles.layout}>
            <div className={styles.grid} role="grid" aria-label={monthLabel} aria-busy={events.loading}>
              {WEEKDAYS.map((d) => (
                <span key={d} className={styles.weekday} role="columnheader">
                  {d}
                </span>
              ))}
              {cells.map((key, i) =>
                key ? (
                  <button
                    key={key}
                    type="button"
                    role="gridcell"
                    className={`${styles.day} ${key === selected ? styles.daySel : ''} ${key === now ? styles.dayToday : ''}`}
                    onClick={() => setSelected(key)}
                    aria-selected={key === selected}
                    aria-label={`${key}${byDay.get(key)?.length ? `, ${byDay.get(key)!.length} event(s)` : ''}`}
                  >
                    <span>{Number(key.slice(8))}</span>
                    {(byDay.get(key) ?? []).slice(0, 2).map((e) => (
                      <i key={e.id} className={styles.chip}>
                        {e.title}
                      </i>
                    ))}
                    {(byDay.get(key)?.length ?? 0) > 2 && <i className={styles.more}>+{byDay.get(key)!.length - 2} more</i>}
                  </button>
                ) : (
                  <span key={`x${i}`} className={styles.blank} aria-hidden />
                ),
              )}
            </div>
            <aside className={styles.dayPanel} aria-label={selectedLabel}>
              <h3 className={ui.h3}>{selectedLabel}</h3>
              {events.loading && <Loading lines={3} />}
              {!events.loading && dayEvents.length === 0 && (
                <p className={ui.muted} style={{ marginTop: '1rem' }}>
                  No events on this day.
                  {isAdmin && (
                    <>
                      {' '}
                      <button type="button" className={styles.link} onClick={() => setForm({})}>
                        Add one
                      </button>
                    </>
                  )}
                </p>
              )}
              {dayEvents.map((e) => (
                <EventRow key={e.id} e={e} onOpen={() => openEvent(e.id)} />
              ))}
            </aside>
          </div>
        )}

        {view === 'list' && !events.error && (
          <>
            {events.loading && <Loading />}
            {!events.loading && events.data?.length === 0 && (
              <EmptyState icon={<CalendarIcon />} title="No upcoming events" text="Festivals and community events will appear here when they are added." />
            )}
            <div className={ui.list}>
              {events.data?.map((e) => (
                <EventRow key={e.id} e={e} onOpen={() => openEvent(e.id)} withDate />
              ))}
            </div>
          </>
        )}
      </section>

      {openId && (
        <Modal title={opened.data?.title ?? 'Event'} onClose={() => openEvent(null)} wide>
          {opened.loading && <Loading lines={4} />}
          {opened.error && <ErrorState message={opened.error} onRetry={opened.reload} />}
          {!opened.loading && !opened.error && !opened.data && <p>This event could not be found.</p>}
          {opened.data && (
            <div className={ui.stack}>
              {opened.data.imageUrl && (
                <ViewableImage src={opened.data.imageUrl} alt="" className={ui.cover} />
              )}
              <div className={ui.row}>
                <span className={ui.badge}>{opened.data.category}</span>
              </div>
              {opened.data.subtitle && <p className={ui.h3}>{opened.data.subtitle}</p>}
              <p className={ui.row}>
                <CalendarIcon />
                {new Date(opened.data.startsAt).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ })}
              </p>
              {opened.data.timeLabel && (
                <p className={ui.row}>
                  <ClockIcon /> {opened.data.timeLabel}
                </p>
              )}
              {opened.data.location && (
                <p className={ui.row}>
                  <PinIcon /> {opened.data.location}
                </p>
              )}
              {opened.data.description && <p className={ui.prose}>{opened.data.description}</p>}
              <EventRsvpBar eventId={opened.data.id} startsAt={opened.data.startsAt} />
              {isAdmin && (
                <div className={ui.row}>
                  <button type="button" className={ui.btnGhost} onClick={() => setForm({ event: opened.data! })}>
                    <PenIcon /> Edit
                  </button>
                  <button type="button" className={ui.btnDanger} onClick={() => remove(opened.data!)}>
                    <TrashIcon /> Delete
                  </button>
                </div>
              )}
            </div>
          )}
        </Modal>
      )}

      {form && (
        <EventFormModal
          event={form.event}
          defaultDate={selected}
          onClose={() => setForm(null)}
          onSaved={(saved) => {
            setForm(null);
            events.reload();
            if (form.event) opened.setData(saved);
          }}
        />
      )}
    </div>
  );
}

function EventRow({ e, onOpen, withDate = false }: { e: CalendarEvent; onOpen: () => void; withDate?: boolean }) {
  const d = new Date(e.startsAt);
  return (
    <button type="button" className={styles.eventRow} onClick={onOpen}>
      {withDate ? (
        <span className={styles.date}>
          <b>{d.toLocaleDateString('en-IN', { day: '2-digit', timeZone: TZ })}</b>
          <small>{d.toLocaleDateString('en-IN', { month: 'short', timeZone: TZ }).toUpperCase()}</small>
        </span>
      ) : e.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={e.imageUrl} alt="" className={styles.thumb} />
      ) : (
        <span className={`${styles.thumb} ${styles.thumbEmpty}`} aria-hidden>
          <CalendarIcon />
        </span>
      )}
      <span className={ui.listMain}>
        <b>{e.title}</b>
        <small>{[e.category, e.subtitle].filter(Boolean).join(' · ')}</small>
        {e.timeLabel && (
          <small>
            <ClockIcon /> {e.timeLabel}
          </small>
        )}
      </span>
      <ChevronIcon aria-hidden />
    </button>
  );
}
