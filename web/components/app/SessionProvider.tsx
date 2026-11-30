'use client';

import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getApi, type Profile } from '@/lib/lotus';
import type { LotusApi } from '@/lib/lotus/api';
import styles from './shell.module.css';

type Toast = { id: number; text: string; tone: 'ok' | 'error' };

type SessionCtx = {
  api: LotusApi;
  me: Profile;
  setMe: (p: Profile) => void;
  notify: (text: string, tone?: Toast['tone']) => void;
  /** Bumped whenever posts change somewhere, so other lists can reload. */
  postsVersion: number;
  bumpPosts: () => void;
};

const Ctx = createContext<SessionCtx | null>(null);

export function useSession(): SessionCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession must be used inside <SessionProvider>');
  return v;
}

/**
 * Loads the signed-in member for every page of the app.
 * With Supabase, visitors without a session are sent to /login.
 */
export default function SessionProvider({ children }: { children: ReactNode }) {
  const api = useMemo(() => getApi(), []);
  const router = useRouter();
  const pathname = usePathname();
  const [me, setMe] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [postsVersion, setPostsVersion] = useState(0);
  const nextId = useRef(1);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const id = await api.getSessionUserId();
        if (!id) {
          router.replace(`/login?next=${encodeURIComponent(pathname)}`);
          return;
        }
        const profile = await api.getProfileById(id);
        if (!alive) return;
        if (!profile) setError('Your profile could not be found. Please sign up again.');
        else setMe(profile);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'Could not load your account.');
      }
    })();
    return () => {
      alive = false;
    };
    // Load once per app visit; pathname is only used for the redirect target.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, router]);

  const notify = useCallback((text: string, tone: Toast['tone'] = 'ok') => {
    const id = nextId.current++;
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);
  const bumpPosts = useCallback(() => setPostsVersion((v) => v + 1), []);

  if (error) {
    return (
      <div className={styles.fullState}>
        <p>{error}</p>
        <button type="button" className={styles.primaryBtn} onClick={() => router.push('/login')}>
          Go to login
        </button>
      </div>
    );
  }
  if (!me) {
    return (
      <div className={styles.fullState} aria-busy="true">
        <span className={styles.spinner} />
      </div>
    );
  }

  return (
    <Ctx.Provider value={{ api, me, setMe, notify, postsVersion, bumpPosts }}>
      {children}
      <div className={styles.toasts} role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`${styles.toast} ${t.tone === 'error' ? styles.toastError : ''}`}>
            {t.text}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
