'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { timeAgo, type Conversation, type Message } from '@/lib/lotus';
import { ArrowLeftIcon, ChatIcon, CloseIcon, FlagIcon, ImageIcon, SendIcon } from '@/components/app/AppIcons';
import Avatar from '@/components/app/Avatar';
import { useSession } from '@/components/app/SessionProvider';
import ReportModal from '@/components/moderation/ReportModal';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import styles from './messenger.module.css';

/** Suggested greetings: a tap puts the words in the message box; nothing is sent until you press Send. */
const GREETINGS = ['Hare Krishna', 'Ram Ram', 'Radhe Radhe', 'Horibol', 'Jai Jagannath', 'Hari Om', 'Namaste'];

// New messages arrive in realtime; this slower check is a safety net (and refreshes attachment links).
const POLL_MS = 30_000;

/** Adds or replaces messages by id, keeping them oldest first. */
const merge = (cur: Message[] | null, more: Message[]) => {
  const byId = new Map((cur ?? []).map((m) => [m.id, m]));
  for (const m of more) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
};
const MAX_MB = 8;

/** Messenger: conversation list and the open conversation. `?c=<id>` opens one, `?to=<memberId>` starts one. */
export default function MessengerView() {
  const { api, notify, refreshCounts } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const activeId = params.get('c');
  const to = params.get('to');
  const about = params.get('about');
  const [filter, setFilter] = useState('');
  const convs = useLoad(() => api.listConversations(), [api]);

  // `?to=` → find or create the 1:1 conversation, then open it.
  useEffect(() => {
    if (!to) return;
    api
      .startConversation(to)
      .then((id) => {
        convs.reload();
        router.replace(`${pathname}?c=${id}`);
      })
      .catch((e) => notify(e instanceof Error ? e.message : 'Could not start the conversation.', 'error'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, to]);

  const active = convs.data?.find((c) => c.id === activeId) ?? null;
  const shown = (convs.data ?? []).filter((c) => !filter.trim() || c.other.fullName.toLowerCase().includes(filter.toLowerCase()) || c.other.username.toLowerCase().includes(filter.toLowerCase()));

  const onActivity = useCallback(
    (id: string, last: Message | null) => {
      convs.setData(
        (cur) =>
          cur
            ?.map((c) => (c.id === id ? { ...c, unread: 0, ...(last ? { lastMessage: `${last.body || '📷 Photo'}`, lastAt: last.createdAt } : {}) } : c))
            .sort((a, b) => b.lastAt.localeCompare(a.lastAt)) ?? cur,
      );
      refreshCounts();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [refreshCounts],
  );

  return (
    <div className={`${ui.card} ${styles.shell} ${activeId ? styles.hasActive : ''}`}>
      <aside className={styles.side} aria-label="Conversations">
        <div className={styles.sideHead}>
          <h1 className={ui.h2}>Messenger</h1>
        </div>
        <input type="search" className={ui.input} placeholder="Search conversations" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Search conversations" />
        <div className={styles.convList}>
          {convs.loading && <Loading label="Loading conversations" lines={4} />}
          {convs.error && <ErrorState message={convs.error} onRetry={convs.reload} />}
          {!convs.loading && !convs.error && shown.length === 0 && (
            <EmptyState
              icon={<ChatIcon />}
              title={filter ? 'No matches' : 'No conversations yet'}
              text={filter ? undefined : 'Open a devotee’s profile and press the message button to say Hare Krishna.'}
              action={filter ? undefined : { label: 'Find devotees', href: '/groups' }}
            />
          )}
          {shown.map((c) => (
            <Link
              key={c.id}
              href={`/messenger?c=${c.id}`}
              className={`${styles.conv} ${c.id === activeId ? styles.convOn : ''}`}
              aria-current={c.id === activeId ? 'true' : undefined}
            >
              <Avatar user={c.other} size={48} link={false} />
              <span className={styles.convText}>
                <b>{c.other.fullName}</b>
                <small className={c.unread ? styles.convUnread : ''}>{c.lastMessage}</small>
              </span>
              <span className={styles.convMeta}>
                <small>{timeAgo(c.lastAt).replace(' ago', '')}</small>
                {c.unread > 0 && <span className={styles.badge} aria-label={`${c.unread} unread`}>{c.unread}</span>}
              </span>
            </Link>
          ))}
        </div>
      </aside>

      <section className={styles.thread} aria-label="Conversation">
        {activeId && active ? (
          <Thread key={active.id} conv={active} about={about} onActivity={onActivity} />
        ) : activeId && convs.loading ? (
          <Loading label="Opening conversation" />
        ) : (
          <EmptyState icon={<ChatIcon />} title={activeId ? 'Conversation not found' : 'Select a conversation'} text="Messages are private between you and the other devotee." />
        )}
      </section>
    </div>
  );
}

function Thread({ conv, about, onActivity }: { conv: Conversation; about: string | null; onActivity: (id: string, last: Message | null) => void }) {
  const { api, me, notify } = useSession();
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState(about ? `Hare Krishna! Is “${about}” still available?` : '');
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [older, setOlder] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [reporting, setReporting] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const lastSeen = useRef<string | null>(null);
  const firstLoad = useRef(true);
  const stickToBottom = useRef(true);

  const seen = useCallback(
    async (last: Message | null) => {
      if (last && last.id !== lastSeen.current) {
        lastSeen.current = last.id;
        await api.markConversationRead(conv.id).catch(() => undefined);
        onActivity(conv.id, last);
      }
    },
    [api, conv.id, onActivity],
  );

  const load = useCallback(async () => {
    try {
      const page = await api.listMessages(conv.id);
      setMessages((cur) => merge(cur, page.messages));
      if (firstLoad.current) {
        setOlder(page.olderCursor);
        firstLoad.current = false;
      }
      setError(null);
      await seen(page.messages[page.messages.length - 1] ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load messages.');
    }
  }, [api, conv.id, seen]);

  // Load now; then realtime delivers new messages, with a slow check as a safety net.
  useEffect(() => {
    load();
    const unsubscribe = api.subscribeToMessages(conv.id, (m) => {
      stickToBottom.current = true;
      setMessages((cur) => merge(cur, [m]));
      if (m.senderId !== me.id) seen(m);
    });
    const t = setInterval(() => document.visibilityState === 'visible' && load(), POLL_MS);
    return () => {
      unsubscribe();
      clearInterval(t);
    };
  }, [api, conv.id, load, me.id, seen]);

  const loadOlder = async () => {
    if (!older) return;
    setLoadingOlder(true);
    stickToBottom.current = false;
    try {
      const page = await api.listMessages(conv.id, { before: older });
      setMessages((cur) => merge(cur, page.messages));
      setOlder(page.olderCursor);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not load earlier messages.', 'error');
    } finally {
      setLoadingOlder(false);
    }
  };

  useEffect(() => {
    if (stickToBottom.current) bottom.current?.scrollIntoView({ block: 'end' });
    stickToBottom.current = true;
  }, [messages?.length]);

  useEffect(() => {
    if (!image) return setPreview(null);
    const url = URL.createObjectURL(image);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  const pick = (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) return notify('Please choose an image.', 'error');
    if (f.size > MAX_MB * 1024 * 1024) return notify(`Images must be ${MAX_MB} MB or smaller.`, 'error');
    setImage(f);
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() && !image) return;
    setSending(true);
    try {
      const m = await api.sendMessage(conv.id, text, image);
      setMessages((cur) => merge(cur, [m]));
      lastSeen.current = m.id;
      onActivity(conv.id, m);
      setText('');
      setImage(null);
      if (fileInput.current) fileInput.current.value = '';
    } catch (err) {
      // Text and photo stay in the composer so nothing is lost.
      notify(err instanceof Error ? err.message : 'Message not sent.', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <header className={styles.threadHead}>
        <Link href="/messenger" className={`${ui.iconBtn} ${styles.back}`} aria-label="Back to conversations">
          <ArrowLeftIcon />
        </Link>
        <Avatar user={conv.other} size={42} />
        <div className={ui.listMain}>
          <b>{conv.other.fullName}</b>
          <small>@{conv.other.username}</small>
        </div>
        <Link href={`/profile/${conv.other.username}`} className={`${ui.btnGhost} ${ui.btnSm}`}>
          Profile
        </Link>
      </header>

      <div className={styles.messages} aria-live="polite">
        {!messages && !error && <Loading label="Loading messages" lines={4} />}
        {error && !messages && <ErrorState message={error} onRetry={load} />}
        {older && (
          <p style={{ textAlign: 'center' }}>
            <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={loadOlder} disabled={loadingOlder}>
              {loadingOlder ? 'Loading…' : 'Load earlier messages'}
            </button>
          </p>
        )}
        {messages?.length === 0 && <p className={ui.muted} style={{ textAlign: 'center', padding: '3rem 0' }}>Say Hare Krishna to start the conversation 🙏</p>}
        {messages?.map((m, i) => {
          const mine = m.senderId === me.id;
          const prev = messages[i - 1];
          const showTime = !prev || new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() > 15 * 60_000;
          return (
            <div key={m.id}>
              {showTime && (
                <p className={styles.time}>
                  {new Date(m.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                </p>
              )}
              <div className={`${styles.bubbleRow} ${mine ? styles.mine : ''}`}>
                <div className={styles.bubble}>
                  {m.imageUrl && (
                    <a href={m.imageUrl} target="_blank" rel="noopener noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={m.imageUrl} alt="Photo" className={styles.msgImg} />
                    </a>
                  )}
                  {m.body && <span>{m.body}</span>}
                </div>
                {!mine && (
                  <button type="button" className={styles.reportBtn} onClick={() => setReporting(m.id)} aria-label="Report this message" title="Report">
                    <FlagIcon />
                  </button>
                )}
              </div>
            </div>
          );
        })}
        {error && messages && <p className={ui.error}>{error}</p>}
        <div ref={bottom} />
      </div>

      {reporting && <ReportModal targetType="message" targetId={reporting} onClose={() => setReporting(null)} />}

      <form className={styles.composer} onSubmit={send}>
        {preview && (
          <span className={styles.preview}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt="Photo to send" />
            <button type="button" onClick={() => setImage(null)} aria-label="Remove photo">
              <CloseIcon />
            </button>
          </span>
        )}
        <div className={styles.greetings} role="group" aria-label="Suggested greetings">
          {GREETINGS.map((g) => (
            <button
              key={g}
              type="button"
              className={styles.greeting}
              onClick={() => {
                setText((cur) => (cur.trim() ? `${cur.replace(/\s+$/, '')} ${g}` : g));
                input.current?.focus();
              }}
            >
              {g}
            </button>
          ))}
        </div>
        <div className={styles.composeRow}>
          <button type="button" className={ui.iconBtn} onClick={() => fileInput.current?.click()} aria-label="Attach a photo">
            <ImageIcon />
          </button>
          <textarea
            ref={input}
            className={styles.composeInput}
            value={text}
            rows={1}
            maxLength={4000}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder="Write a message…"
            aria-label="Message"
          />
          <button type="submit" className={ui.btn} disabled={sending || (!text.trim() && !image)} aria-label="Send">
            <SendIcon />
          </button>
        </div>
        <input ref={fileInput} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
      </form>
    </>
  );
}
