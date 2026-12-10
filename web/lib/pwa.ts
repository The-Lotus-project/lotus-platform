/**
 * Installable LOTUS (Progressive Web App), browser side.
 *
 * - startPwa() runs once on every page, before React starts (instrumentation-client.ts).
 *   It registers the service worker (public/sw.js) and remembers the browser's
 *   install offer, which Chrome, Edge and Samsung Internet send only once per
 *   page load, often before Settings → Install LOTUS is opened.
 * - LOTUS never shows its own install popup: the offer is only used when the
 *   member presses "Install LOTUS" in Settings. The browser's own install icon
 *   and menu items are left as they are.
 */

/** The browser's install offer (Chrome, Edge, Samsung Internet, Android). */
export type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

export const PWA_CHANGE_EVENT = 'lotus-pwa-change';

type PwaWindow = Window & { __lotusInstall?: InstallPromptEvent | null; __lotusInstalled?: boolean };

const w = () => (typeof window === 'undefined' ? null : (window as PwaWindow));

function changed() {
  window.dispatchEvent(new Event(PWA_CHANGE_EVENT));
}

/** True when LOTUS is open as the installed app (its own window or home-screen app). */
export function isStandalone(): boolean {
  const win = w();
  if (!win) return false;
  const mm = (q: string) => typeof win.matchMedia === 'function' && win.matchMedia(q).matches;
  return (
    mm('(display-mode: standalone)') ||
    mm('(display-mode: fullscreen)') ||
    mm('(display-mode: minimal-ui)') ||
    mm('(display-mode: window-controls-overlay)') ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** iPhone and iPad (iPadOS reports itself as a Mac with a touch screen). */
export function isAppleMobile(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

/** Safari on a Mac (macOS Sonoma and later: File → Add to Dock). */
export function isMacSafari(): boolean {
  if (typeof navigator === 'undefined' || isAppleMobile()) return false;
  const ua = navigator.userAgent;
  return /Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrome|Chromium|CriOS|Edg|Firefox|OPR/.test(ua);
}

export function getInstallPrompt(): InstallPromptEvent | null {
  return w()?.__lotusInstall ?? null;
}

/** Installed during this visit (the browser said so). */
export function installedThisVisit(): boolean {
  return w()?.__lotusInstalled === true;
}

/** Opens the browser's own install window. Returns true when the member accepted. */
export async function promptInstall(): Promise<boolean> {
  const win = w();
  const evt = win?.__lotusInstall;
  if (!win || !evt) return false;
  // An offer can be used only once.
  win.__lotusInstall = null;
  changed();
  await evt.prompt();
  const { outcome } = await evt.userChoice;
  return outcome === 'accepted';
}

let started = false;

export function startPwa(): void {
  const win = w();
  if (!win || started) return;
  started = true;

  win.addEventListener('beforeinstallprompt', (e) => {
    // Not prevented: the browser keeps its own install icon / banner behaviour.
    win.__lotusInstall = e as InstallPromptEvent;
    changed();
  });
  win.addEventListener('appinstalled', () => {
    win.__lotusInstall = null;
    win.__lotusInstalled = true;
    changed();
  });

  // Production only, so local development never serves stale files.
  if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator) || !win.isSecureContext) return;
  const register = () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {
      /* LOTUS works the same without it */
    });
  };
  if (document.readyState === 'complete') register();
  else win.addEventListener('load', register, { once: true });
}
