'use client';

import { useState } from 'react';
import { EVENT_CATEGORIES, type CalendarEvent, type EventCategory } from '@/lib/lotus';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import ImageField from '@/components/ui/ImageField';
import { Notice } from '@/components/ui/States';
import ui from '@/components/ui/ui.module.css';

/** "2026-05-25T19:00" in India time → ISO string. */
const istToIso = (local: string) => new Date(`${local}:00+05:30`).toISOString();
/** ISO → "2026-05-25T19:00" in India time, for <input type="datetime-local">. */
const isoToIst = (iso: string) => new Date(new Date(iso).getTime() + 5.5 * 3600_000).toISOString().slice(0, 16);

/** Add or edit a calendar event (administrators only; enforced by RLS). Times are entered in IST. */
export default function EventFormModal({
  event,
  defaultDate,
  onClose,
  onSaved,
}: {
  event?: CalendarEvent;
  defaultDate?: string;
  onClose: () => void;
  onSaved: (e: CalendarEvent) => void;
}) {
  const { api, notify } = useSession();
  const [title, setTitle] = useState(event?.title ?? '');
  const [subtitle, setSubtitle] = useState(event?.subtitle ?? '');
  const [description, setDescription] = useState(event?.description ?? '');
  const [location, setLocation] = useState(event?.location ?? '');
  const [category, setCategory] = useState<EventCategory>((EVENT_CATEGORIES as readonly string[]).includes(event?.category ?? '') ? (event!.category as EventCategory) : 'Festival');
  const [when, setWhen] = useState(event ? isoToIst(event.startsAt) : `${defaultDate ?? new Date().toISOString().slice(0, 10)}T19:00`);
  const [timeLabel, setTimeLabel] = useState(event?.timeLabel ?? '');
  const [imageUrl, setImageUrl] = useState(event?.imageUrl ?? '');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const errors = {
    title: title.trim().length < 3 ? 'Enter a title of at least 3 characters.' : null,
    when: !when || Number.isNaN(new Date(`${when}:00+05:30`).getTime()) ? 'Choose a date and time.' : null,
  };

  const save = async () => {
    setTouched(true);
    if (errors.title || errors.when) return;
    setSaving(true);
    setError(null);
    try {
      const label =
        timeLabel.trim() ||
        `${new Date(istToIso(when)).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).toUpperCase()} IST`;
      const saved = await api.saveEvent({ id: event?.id, title, subtitle, description, location, category, startsAt: istToIso(when), timeLabel: label, imageUrl });
      notify(event ? 'Event updated.' : 'Event added to the calendar.');
      onSaved(saved);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the event.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      wide
      title={event ? 'Edit event' : 'Add event'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={ui.btnGhost} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={ui.btn} onClick={save} disabled={saving || uploading}>
            {saving ? 'Saving…' : event ? 'Save changes' : 'Add event'}
          </button>
        </>
      }
    >
      <div className={ui.formGrid}>
        <label className={`${ui.field} ${ui.full}`}>
          <span className={ui.label}>Title</span>
          <input className={`${ui.input} ${touched && errors.title ? ui.invalid : ''}`} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Ekadashi Kirtan Night" />
          {touched && errors.title && <span className={ui.error}>{errors.title}</span>}
        </label>
        <label className={ui.field}>
          <span className={ui.label}>Short line</span>
          <input className={ui.input} value={subtitle} maxLength={120} onChange={(e) => setSubtitle(e.target.value)} placeholder="Online Kirtan & Discourse" />
        </label>
        <label className={ui.field}>
          <span className={ui.label}>Type</span>
          <select className={ui.select} value={category} onChange={(e) => setCategory(e.target.value as EventCategory)}>
            {EVENT_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className={ui.field}>
          <span className={ui.label}>Starts (India time)</span>
          <input type="datetime-local" className={`${ui.input} ${touched && errors.when ? ui.invalid : ''}`} value={when} onChange={(e) => setWhen(e.target.value)} />
          {touched && errors.when && <span className={ui.error}>{errors.when}</span>}
        </label>
        <label className={ui.field}>
          <span className={ui.label}>Time label (optional)</span>
          <input className={ui.input} value={timeLabel} maxLength={40} onChange={(e) => setTimeLabel(e.target.value)} placeholder="Filled in from the time if empty" />
        </label>
        <label className={`${ui.field} ${ui.full}`}>
          <span className={ui.label}>Location</span>
          <input className={ui.input} value={location} maxLength={120} onChange={(e) => setLocation(e.target.value)} placeholder="Online, or temple and city" />
        </label>
        <label className={`${ui.field} ${ui.full}`}>
          <span className={ui.label}>Details</span>
          <textarea className={ui.textarea} value={description} maxLength={3000} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <div className={ui.full}>
          <ImageField label="Image" value={imageUrl} onChange={setImageUrl} onBusy={setUploading} />
        </div>
        {error && (
          <div className={ui.full}>
            <Notice tone="error">{error}</Notice>
          </div>
        )}
      </div>
    </Modal>
  );
}
