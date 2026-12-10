/*
 * LOTUS service worker.
 *
 * What it does:
 *  - Keeps LOTUS's own static files (the hashed JavaScript, CSS and fonts in
 *    /_next/static/, the app icons and the brand images) in a cache, so the
 *    installed app opens quickly.
 *  - Shows a small "You are offline" page when a page cannot be loaded because
 *    there is no connection.
 *
 * What it never does:
 *  - It never stores pages (HTML) or page data, so no member's feed, profile,
 *    messages or admin screens are ever written to the device by LOTUS.
 *  - It never touches sign-in: /auth, /login, /signup, password pages, /admin,
 *    /api and every Supabase request go straight to the network, untouched.
 *    Sign-in lives in cookies, which this file cannot read or change, so an
 *    update of this file can never log anyone out.
 *  - It never caches requests to other websites (Supabase, Cloudflare, ...).
 *
 * Updating: change VERSION when this file changes. Browsers check this file on
 * every visit. A new version waits quietly until every LOTUS tab or app window
 * is closed, then takes over on the next start and deletes the old caches.
 * Nothing is reloaded or cleared while someone is using LOTUS.
 */
const VERSION = 'v2';
const STATIC_CACHE = `lotus-static-${VERSION}`;
const OFFLINE_CACHE = `lotus-offline-${VERSION}`;
const OFFLINE_URL = '/offline.html';
const PRECACHE = [OFFLINE_URL, '/icons/icon-192.png', '/icons/icon-512.png'];
const MAX_STATIC_ENTRIES = 250;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(OFFLINE_CACHE)
      .then((cache) => cache.addAll(PRECACHE.map((u) => new Request(u, { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('lotus-') && k !== STATIC_CACHE && k !== OFFLINE_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

/** Paths that must always go straight to the network (sign-in, admin, data). */
function neverTouch(path) {
  return (
    path.startsWith('/api/') ||
    path.startsWith('/auth') ||
    path.startsWith('/admin') ||
    path.startsWith('/login') ||
    path.startsWith('/signup') ||
    path === '/forgot-password' ||
    path === '/reset-password' ||
    path === '/sw.js'
  );
}

/** LOTUS's own public files: the same for every visitor, never private. */
function isStaticAsset(url) {
  const p = url.pathname;
  if (url.search) return false;
  return (
    p.startsWith('/_next/static/') ||
    p.startsWith('/icons/') ||
    p.startsWith('/brand/') ||
    p.startsWith('/lotus/')
  );
}

async function trim(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_STATIC_ENTRIES; i++) await cache.delete(keys[i]);
}

function keep(cache, request, res) {
  if (res.ok && res.type === 'basic' && !(res.headers.get('cache-control') || '').includes('no-store')) {
    cache.put(request, res.clone()).then(() => trim(cache));
  }
  return res;
}

/** /_next/static/ files have a unique name per build: once stored they never change. */
async function cacheFirst(request) {
  const cache = await caches.open(STATIC_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  return keep(cache, request, await fetch(request));
}

/** Icons and brand images: show the stored copy at once, refresh it in the background. */
async function staleWhileRevalidate(event, request) {
  const cache = await caches.open(STATIC_CACHE);
  // Any LOTUS cache: the offline page's icons are stored with the offline page.
  const hit = await caches.match(request);
  const fresh = fetch(request).then((res) => keep(cache, request, res));
  if (hit) {
    event.waitUntil(fresh.catch(() => undefined));
    return hit;
  }
  return fresh;
}

async function pageOrOffline(request) {
  try {
    return await fetch(request);
  } catch (err) {
    const offline = await caches.match(OFFLINE_URL, { cacheName: OFFLINE_CACHE });
    if (offline) return offline;
    throw err;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Other websites (Supabase, Cloudflare, fonts, ...) are never handled here.
  if (url.origin !== self.location.origin) return;
  if (neverTouch(url.pathname)) return;

  if (request.mode === 'navigate') {
    // Pages always come from the network; the offline page only when there is no connection.
    event.respondWith(pageOrOffline(request));
    return;
  }
  if (isStaticAsset(url)) {
    event.respondWith(url.pathname.startsWith('/_next/static/') ? cacheFirst(request) : staleWhileRevalidate(event, request));
  }
  // Everything else (page data, uploads, ...) goes to the network as normal.
});
