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
  const want = viewportFor(on);
  const metas = document.querySelectorAll<HTMLMetaElement>('meta[name="viewport"]');
  if (!metas.length) {
    const meta = document.createElement('meta');
    meta.name = 'viewport';
    meta.content = want;
    document.head.appendChild(meta);
  }
  // Next.js may stream its own viewport tag after ours: every copy gets the same value.
  metas.forEach((m) => {
    if (m.content !== want) m.content = want;
  });
  if (on) document.documentElement.setAttribute('data-desktop-mode', 'on');
  else document.documentElement.removeAttribute('data-desktop-mode');
  fitDesktopWidth(on);
}

/**
 * Some phone browsers (for example Chrome with its own "Desktop site" option, or an
 * installed app) do not honour width=1440 and lay the page out about 980px wide, where
 * the tablet layout would apply. Then the whole desktop design is scaled down to the
 * width the browser gave (CSS variable --desktop-scale), and the shell keeps its
 * three desktop columns (see shell.module.css), so it still looks like a laptop screen.
 */
export function fitDesktopWidth(on: boolean): void {
  const root = document.documentElement;
  const w = root.clientWidth;
  if (on && w > 0 && w < DESKTOP_WIDTH) root.style.setProperty('--desktop-scale', String(w / DESKTOP_WIDTH));
  else root.style.removeProperty('--desktop-scale');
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
 * Runs before the page is painted (first thing in <body>), so a phone in Desktop Mode
 * never flashes the mobile layout first. Next.js can stream its own viewport tag
 * later in the page, so a small observer sets any viewport tag added while the
 * page loads, and stops once the page has loaded.
 */
export const DESKTOP_MODE_BOOT_SCRIPT = `(function(){try{if(localStorage.getItem(${JSON.stringify(DESKTOP_MODE_KEY)})!=='on')return;var V=${JSON.stringify(DESKTOP_VIEWPORT)};var fix=function(){var ms=document.querySelectorAll('meta[name="viewport"]');for(var i=0;i<ms.length;i++){if(ms[i].content!==V)ms[i].content=V;}return ms.length;};if(!fix()){var m=document.createElement('meta');m.name='viewport';m.content=V;document.head.appendChild(m);}var r=document.documentElement;r.setAttribute('data-desktop-mode','on');var fit=function(){var w=r.clientWidth;if(w>0&&w<${DESKTOP_WIDTH})r.style.setProperty('--desktop-scale',String(w/${DESKTOP_WIDTH}));else r.style.removeProperty('--desktop-scale');};fit();var o=new MutationObserver(fix);o.observe(r,{childList:true,subtree:true});window.addEventListener('load',function(){fix();fit();o.disconnect();});}catch(e){}})();`;
