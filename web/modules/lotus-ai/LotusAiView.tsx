'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { SendIcon, SparkIcon } from '@/components/app/AppIcons';
import Avatar from '@/components/app/Avatar';
import { useSession } from '@/components/app/SessionProvider';
import { EmptyState, Loading, Notice, PageHeader } from '@/components/ui/States';
import ui from '@/components/ui/ui.module.css';
import styles from './lotus-ai.module.css';

type Turn = { role: 'user' | 'assistant'; content: string };
const SUGGESTIONS = [
  'What does Bhagavad-gita 2.47 teach about work?',
  'How can I chant 16 rounds steadily every day?',
  'Why is Ekadashi observed?',
  'Give me a simple plan to start reading Srimad-Bhagavatam.',
];
const MAX = 2000;

/** Lotus AI chat. Shows a clear "not available" state unless the server has it switched on. */
export default function LotusAiView() {
  const { me } = useSession();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch('/api/lotus-ai')
      .then((r) => (r.ok ? r.json() : { enabled: false }))
      .then((d: { enabled?: boolean }) => setEnabled(Boolean(d.enabled)))
      .catch(() => setEnabled(false));
  }, []);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [turns.length, asking]);

  const ask = async (text: string) => {
    const q = text.trim();
    if (!q || asking) return;
    const next: Turn[] = [...turns, { role: 'user', content: q }];
    setTurns(next);
    setDraft('');
    setAsking(true);
    setError(null);
    try {
      const res = await fetch('/api/lotus-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: next }),
      });
      const data = (await res.json().catch(() => ({}))) as { reply?: string; error?: string };
      if (!res.ok || !data.reply) throw new Error(data.error || 'Lotus AI could not answer just now.');
      setTurns((cur) => [...cur, { role: 'assistant', content: data.reply! }]);
    } catch (e) {
      // Put the question back so it is not lost.
      setTurns(turns);
      setDraft(q);
      setError(e instanceof Error ? e.message : 'Lotus AI could not answer just now.');
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className={ui.page}>
      <PageHeader eyebrow="Learn" title="Lotus AI" subtitle="A study companion for scripture, festivals and daily practice." />

      {enabled === null && (
        <div className={ui.card}>
          <Loading lines={3} />
        </div>
      )}

      {enabled === false && (
        <section className={ui.card}>
          <EmptyState
            icon={<SparkIcon />}
            title="Lotus AI is not available yet"
            text="The LOTUS team has not switched on the AI companion for this website. Until then, explore communities and the Vedic Calendar, or tell us what you would like it to help with."
            action={{ label: 'Send feedback', href: '/feedback' }}
          />
        </section>
      )}

      {enabled && (
        <section className={`${ui.card} ${styles.chat}`} aria-label="Conversation with Lotus AI">
          <Notice icon={<SparkIcon />}>
            Lotus AI can make mistakes. Check important points with scripture and your teachers. Your questions are sent to an AI service to answer them; please do not share private
            details. <Link href="/terms">Privacy Policy</Link>
          </Notice>
          <div className={styles.log} aria-live="polite">
            {turns.length === 0 && (
              <div className={styles.suggest}>
                <p className={ui.muted}>Try asking:</p>
                {SUGGESTIONS.map((s) => (
                  <button key={s} type="button" className={styles.chip} onClick={() => ask(s)}>
                    {s}
                  </button>
                ))}
              </div>
            )}
            {turns.map((t, i) => (
              <div key={i} className={`${styles.turn} ${t.role === 'user' ? styles.user : ''}`}>
                {t.role === 'user' ? (
                  <Avatar user={me} size={34} link={false} />
                ) : (
                  <span className={styles.bot} aria-hidden>
                    <SparkIcon />
                  </span>
                )}
                <div className={styles.bubble}>
                  <span className="sr-only">{t.role === 'user' ? 'You said: ' : 'Lotus AI said: '}</span>
                  {t.content}
                </div>
              </div>
            ))}
            {asking && (
              <div className={styles.turn}>
                <span className={styles.bot} aria-hidden>
                  <SparkIcon />
                </span>
                <div className={`${styles.bubble} ${styles.thinking}`}>Lotus AI is thinking…</div>
              </div>
            )}
            <div ref={bottom} />
          </div>
          {error && <Notice tone="error">{error}</Notice>}
          <form
            className={styles.composer}
            onSubmit={(e) => {
              e.preventDefault();
              ask(draft);
            }}
          >
            <textarea
              className={styles.input}
              value={draft}
              maxLength={MAX}
              rows={2}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  ask(draft);
                }
              }}
              placeholder="Ask about scripture, festivals or your sadhana…"
              aria-label="Your question"
            />
            <div className={ui.row}>
              {turns.length > 0 && (
                <button type="button" className={ui.btnGhost} onClick={() => (setTurns([]), setError(null))} disabled={asking}>
                  New conversation
                </button>
              )}
              <button type="submit" className={ui.btn} disabled={asking || !draft.trim()}>
                <SendIcon /> Ask
              </button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
