'use client';

import { Turnstile, type TurnstileInstance } from '@marsidev/react-turnstile';
import { useCallback, useRef, useState } from 'react';

/**
 * Cloudflare Turnstile CAPTCHA for the Supabase sign-in, sign-up and password-reset requests.
 *
 * The site key is public (NEXT_PUBLIC_TURNSTILE_SITE_KEY). The secret key is never in this app:
 * it is entered in Supabase (Authentication → Attack Protection), and Supabase checks every token.
 * Without a site key the widget is not shown and requests are sent as before, so the website keeps
 * working until CAPTCHA is switched on in both Vercel and Supabase.
 */
export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '';

export const CAPTCHA_MESSAGES = {
  required: 'Please complete the security check first.',
  expired: 'The security check expired. Please complete it again.',
  failed: 'The security check could not be verified. Please complete it again and retry.',
  unavailable: 'The security check could not load. Check your internet connection, then reload the page.',
} as const;

/** Supabase answers with an error mentioning "captcha" when a token is missing, used or invalid. */
export const isCaptchaError = (message: string | undefined | null) => !!message && /captcha/i.test(message);

type Status = 'waiting' | 'ok' | 'expired' | 'error';

export function useCaptcha({ theme = 'light' }: { theme?: 'light' | 'dark' | 'auto' } = {}) {
  const ref = useRef<TurnstileInstance | undefined>(undefined);
  const [token, setToken] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>('waiting');
  const enabled = TURNSTILE_SITE_KEY !== '';

  /** Tokens work once: get a fresh one after every attempt, whether it succeeded or not. */
  const reset = useCallback(() => {
    setToken(null);
    setStatus('waiting');
    ref.current?.reset();
  }, []);

  const widget = enabled ? (
    <div className="captcha">
      <Turnstile
        ref={ref}
        siteKey={TURNSTILE_SITE_KEY}
        options={{ theme, size: 'flexible', language: 'auto', refreshExpired: 'auto' }}
        onSuccess={(t) => {
          setToken(t);
          setStatus('ok');
        }}
        onExpire={() => {
          setToken(null);
          setStatus('expired');
        }}
        onError={() => {
          setToken(null);
          setStatus('error');
        }}
        scriptOptions={{
          // Cloudflare's script could not load (offline, blocked or an outage).
          onError: () => {
            setToken(null);
            setStatus('error');
          },
        }}
        onTimeout={() => {
          setToken(null);
          setStatus('expired');
        }}
      />
    </div>
  ) : null;

  const message = status === 'expired' ? CAPTCHA_MESSAGES.expired : status === 'error' ? CAPTCHA_MESSAGES.unavailable : null;

  return {
    enabled,
    /** Pass as `options.captchaToken` to Supabase (undefined when CAPTCHA is not configured). */
    token: token ?? undefined,
    /** True when a request may be sent. */
    ready: !enabled || token !== null,
    widget,
    message,
    reset,
  };
}
