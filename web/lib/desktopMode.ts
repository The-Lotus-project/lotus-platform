/**
 * Works with the browser's own "Desktop site" option (Chrome's ⋮ menu, Safari's
 * "Request Desktop Website", Firefox's "Desktop site"). LOTUS has no switch of its own.
 *
 * With that option on, a phone browser ignores the page's width=device-width and lays
 * the page out on a desktop-sized canvas (about 980px) that is much wider than the
 * phone's screen. At that width the tablet layout would apply, so instead LOTUS shows
 * its full desktop design (three columns, header tabs with text) scaled to fit the
 * canvas (CSS variable --desktop-scale; rules keyed on html[data-desktop-mode='on']).
 * Turn the browser option off and the page is the normal phone layout again.
 *
 * Detection: the layout width is far wider than the screen. A normal desktop or tablet
 * browser never lays out wider than its screen, so nothing changes there. Only the
 * layout changes: never sign-in, permissions or data.
 */
/** Laptop desktop width: the full three-column LOTUS layout (menu, page, right sidebar). */
export const DESKTOP_WIDTH = 1440;
/** Layout this much wider than the screen = the browser's desktop-site option is on. */
export const DESKTOP_SITE_RATIO = 1.5;
/** The old in-app switch (removed 10 Dec 2026); its saved value is cleared. */
const OLD_SWITCH_KEY = 'lotus-desktop-mode';

/** True when the browser lays the page out much wider than the screen (desktop-site option). */
export function isBrowserDesktopSite(): boolean {
  const layout = document.documentElement.clientWidth;
  const screenW = window.screen?.width || 0;
  return layout > 0 && screenW > 0 && layout < DESKTOP_WIDTH && layout >= screenW * DESKTOP_SITE_RATIO;
}

/** Marks <html> and sets the scale so the desktop design fits the width the browser gave. */
export function applyDesktopSite(): void {
  const root = document.documentElement;
  if (isBrowserDesktopSite()) {
    root.setAttribute('data-desktop-mode', 'on');
    root.style.setProperty('--desktop-scale', String(root.clientWidth / DESKTOP_WIDTH));
  } else {
    root.removeAttribute('data-desktop-mode');
    root.style.removeProperty('--desktop-scale');
  }
}

/** Runs first thing in <body>, so a phone in desktop-site mode never flashes the tablet layout. */
export const DESKTOP_SITE_BOOT_SCRIPT = `(function(){try{localStorage.removeItem(${JSON.stringify(OLD_SWITCH_KEY)});}catch(e){}try{var r=document.documentElement,w=r.clientWidth,s=(window.screen&&window.screen.width)||0;if(w>0&&s>0&&w<${DESKTOP_WIDTH}&&w>=s*${DESKTOP_SITE_RATIO}){r.setAttribute('data-desktop-mode','on');r.style.setProperty('--desktop-scale',String(w/${DESKTOP_WIDTH}));}}catch(e){}})();`;
