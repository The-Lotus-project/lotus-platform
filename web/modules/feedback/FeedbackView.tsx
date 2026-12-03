'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { FeedbackCategory } from '@/lib/lotus';
import { CheckCircleIcon, SendIcon } from '@/components/app/AppIcons';
import { useSession } from '@/components/app/SessionProvider';
import { Notice, PageHeader } from '@/components/ui/States';
import ui from '@/components/ui/ui.module.css';
import styles from './feedback.module.css';

const CATEGORIES: { value: FeedbackCategory; label: string; hint: string }[] = [
  { value: 'idea', label: '💡 Idea', hint: 'Something LOTUS could add or do better' },
  { value: 'problem', label: '🐞 Problem', hint: 'Something is broken or confusing' },
  { value: 'praise', label: '🙏 Praise', hint: 'Something you love' },
  { value: 'other', label: '💬 Other', hint: 'Anything else' },
];
const PAGES = ['General', 'Newsfeed', 'Profile', 'Communities', 'Reels', 'Marketplace', 'Messenger', 'Vedic Calendar', 'Daily Activity', 'Settings'];
const MIN = 10;
const MAX = 2000;

/** Feedback form, saved to the existing `feedback` table. */
export default function FeedbackView() {
  const { api } = useSession();
  const [category, setCategory] = useState<FeedbackCategory>('idea');
  const [rating, setRating] = useState<number | null>(null);
  const [page, setPage] = useState('General');
  const [message, setMessage] = useState('');
  const [touched, setTouched] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const length = message.trim().length;
  const invalid = length < MIN ? `Please write at least ${MIN} characters.` : length > MAX ? `Please keep it under ${MAX} characters.` : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (invalid) return;
    setSending(true);
    setError(null);
    try {
      await api.sendFeedback({ category, rating, message, page });
      setSent(true);
    } catch (err) {
      // The text stays in the box so nothing is lost.
      setError(err instanceof Error ? err.message : 'Could not send your feedback.');
    } finally {
      setSending(false);
    }
  };

  const reset = () => {
    setSent(false);
    setMessage('');
    setRating(null);
    setTouched(false);
  };

  return (
    <div className={ui.page}>
      <PageHeader eyebrow="Grow together" title="Feedback" subtitle="Help us shape LOTUS. The team reads every message." />
      {sent ? (
        <section className={`${ui.card} ${ui.state}`} aria-live="polite">
          <span className={ui.stateIcon} aria-hidden>
            <CheckCircleIcon />
          </span>
          <p className={ui.stateTitle}>Thank you! Your feedback was sent.</p>
          <p>We appreciate you helping the community grow. Hare Krishna! 🙏</p>
          <div className={ui.row}>
            <button type="button" className={ui.btnGhost} onClick={reset}>
              Send more feedback
            </button>
            <Link href="/feed" className={ui.btn}>
              Back to Newsfeed
            </Link>
          </div>
        </section>
      ) : (
        <form className={`${ui.card} ${ui.stack}`} onSubmit={submit} noValidate>
          <fieldset className={styles.fieldset}>
            <legend className={ui.label}>What is it about?</legend>
            <div className={styles.cats}>
              {CATEGORIES.map((c) => (
                <label key={c.value} className={`${styles.cat} ${category === c.value ? styles.catOn : ''}`}>
                  <input type="radio" name="category" value={c.value} checked={category === c.value} onChange={() => setCategory(c.value)} />
                  <b>{c.label}</b>
                  <small>{c.hint}</small>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className={styles.fieldset}>
            <legend className={ui.label}>How is your LOTUS experience? (optional)</legend>
            <div className={styles.stars} role="radiogroup" aria-label="Rating">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={rating === n}
                  aria-label={`${n} out of 5`}
                  className={`${styles.star} ${rating !== null && n <= rating ? styles.starOn : ''}`}
                  onClick={() => setRating(rating === n ? null : n)}
                >
                  ★
                </button>
              ))}
              {rating !== null && (
                <button type="button" className={ui.btnSm + ' ' + ui.btnGhost} onClick={() => setRating(null)}>
                  Clear
                </button>
              )}
            </div>
          </fieldset>

          <label className={ui.field}>
            <span className={ui.label}>Which part of LOTUS?</span>
            <select className={ui.select} value={page} onChange={(e) => setPage(e.target.value)}>
              {PAGES.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>

          <label className={ui.field}>
            <span className={ui.label}>Your message</span>
            <textarea
              className={`${ui.textarea} ${touched && invalid ? ui.invalid : ''}`}
              value={message}
              maxLength={MAX}
              onChange={(e) => setMessage(e.target.value)}
              onBlur={() => setTouched(true)}
              placeholder="Tell us what you think…"
              aria-invalid={touched && Boolean(invalid)}
              aria-describedby="feedback-count feedback-error"
            />
            <span className={ui.spread}>
              <span id="feedback-error" className={ui.error}>
                {touched && invalid}
              </span>
              <span id="feedback-count" className={ui.hint}>
                {length}/{MAX}
              </span>
            </span>
          </label>

          {error && <Notice tone="error">{error}</Notice>}

          <div className={ui.row}>
            <button type="submit" className={ui.btn} disabled={sending}>
              <SendIcon /> {sending ? 'Sending…' : 'Send feedback'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
