/**
 * Desktop Mode (user controlled).
 *
 * OFF (default) = Responsive Mode: the normal LOTUS design adapted to the screen.
 * ON            = the original LOTUS desktop interface on every device. It works like a
 *                 browser's "desktop site" option: the page is laid out on a fixed
 *                 desktop-width viewport, so the existing desktop CSS is used unchanged
 *                 (three columns, sidebars, header tabs). On a phone the page can then be
 *                 zoomed and scrolled. No separate desktop design exists.
 *
 * The choice is saved in this browser (localStorage), so it lasts across pages and
 * visits. It only changes the viewport: it never touches sign-in, permissions or data.
 */
export const DESKTOP_MODE_KEY = 'lotus-desktop-mode';
/** Laptop desktop width: the full three-column LOTUS layout (menu, page, right sidebar). */
export const DESKTOP_WIDTH = 1440;
export const RESPONSIVE_VIEWPORT = 'width=device-width, initial-scale=1';
export const DESKTOP_VIEWPORT = `width=${DESKTOP_WIDTH}`;
export const DESKTOP_MODE_EVENT = 'lotus-desktop-mode-change';

export function viewportFor(on: boolean): string {
  return on ? DESKTOP_VIEWPORT : RESPONSIVE_VIEWPORT;
}

export function readDesktopMode(): boolean {
  try {
    return localStorage.getItem(DESKTOP_MODE_KEY) === 'on';
  } catch {
    return false;
  }
}

/** Points the page's viewport tag at the chosen mode and marks <html> for styling. */
export function applyDesktopMode(on: boolean): void {
  let meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'viewport';
    document.head.appendChild(meta);
  }
  const want = viewportFor(on);
  if (meta.content !== want) meta.content = want;
  if (on) document.documentElement.setAttribute('data-desktop-mode', 'on');
  else document.documentElement.removeAttribute('data-desktop-mode');
}

export function setDesktopMode(on: boolean): void {
  try {
    if (on) localStorage.setItem(DESKTOP_MODE_KEY, 'on');
    else localStorage.removeItem(DESKTOP_MODE_KEY);
  } catch {
    /* private mode: the choice lasts for this page */
  }
  applyDesktopMode(on);
  window.dispatchEvent(new CustomEvent(DESKTOP_MODE_EVENT, { detail: on }));
}

/**
 * Runs before the page is painted (first thing in <body>, after <head> is parsed),
 * so a phone in Desktop Mode never flashes the mobile layout first.
 */
export const DESKTOP_MODE_BOOT_SCRIPT = `(function(){try{if(localStorage.getItem(${JSON.stringify(DESKTOP_MODE_KEY)})!=='on')return;var m=document.querySelector('meta[name="viewport"]');if(!m){m=document.createElement('meta');m.name='viewport';document.head.appendChild(m);}m.content=${JSON.stringify(DESKTOP_VIEWPORT)};document.documentElement.setAttribute('data-desktop-mode','on');}catch(e){}})();`;
