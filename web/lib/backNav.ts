/**
 * Step-by-step Back for LOTUS: remembers the pages visited in this tab (sessionStorage),
 * so the Back button can go one page back, like the phone's own back button.
 * When there is no earlier LOTUS page (a link opened straight into a page), Back goes
 * to the parent page instead of leaving the website.
 */
const KEY = 'lotus-back-trail';
const MAX = 50;

function read(): string[] {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function write(trail: string[]) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(trail.slice(-MAX)));
  } catch {
    /* private mode: Back falls back to the parent page */
  }
}

/** Call on every page change. Going back to the page before the current one pops the trail. */
export function recordVisit(path: string) {
  const trail = read();
  if (trail[trail.length - 1] === path) return;
  if (trail[trail.length - 2] === path) trail.pop();
  else trail.push(path);
  write(trail);
}

/** True when the browser's previous entry is a LOTUS page from this visit. */
export function canGoBack(): boolean {
  return read().length > 1;
}

/** Parent of a path: /settings/profile → /settings, /groups/abc → /groups, /settings → fallback. */
export function parentPath(path: string, fallback: string): string {
  const parts = path.split('?')[0].split('/').filter(Boolean);
  if (parts.length <= 1) return fallback;
  return `/${parts.slice(0, -1).join('/')}`;
}
