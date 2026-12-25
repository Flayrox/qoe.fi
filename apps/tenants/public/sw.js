// =====================================================================
// 📴 Service worker qoefi — page hors ligne mise en cache
// =====================================================================
// Stratégie volontairement simple et sans piège :
//   - navigation : RÉSEAU D'ABORD ; repli sur `/hors-ligne` caché seulement
//     si la requête réseau échoue (hors ligne). Le retour du réseau reprend
//     donc la main immédiatement, sans rechargement forcé ;
//   - assets statiques hachés (`/_next/static/*`) : cache d'abord, puis
//     réseau et mise en cache ;
//   - installation : pré-cache de `/hors-ligne` et de ses CSS/JS/polices.
// Aucune réponse HTML de navigation n'est mise en cache : pas de contenu
// périmé ni de données personnelles conservées.
// =====================================================================

const CACHE_PREFIX = 'qoe-offline-';
const CACHE_NAME = 'qoe-offline-v1';
const OFFLINE_URL = '/hors-ligne';
const STATIC_PRECACHE = ['/icon.svg'];

function isStaticAsset(url) {
  if (url.pathname.startsWith('/_next/static/')) return true;
  if (url.pathname === '/icon.svg' || url.pathname === '/health.svg') return true;
  return /\.(?:css|js|mjs|woff2?|svg|png|jpe?g|gif|webp|ico)$/i.test(url.pathname);
}

function escapeFallbackHtml() {
  return [
    '<!doctype html>',
    '<html lang="fr">',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>Hors ligne — qoefi</title>',
    '<body><main><h1>Vous n’êtes pas connecté à Internet</h1>',
    '<p>Reconnectez-vous puis réessayez.</p></main></body>',
    '</html>',
  ].join('');
}

async function cacheStylesheetFonts(cache, stylesheetUrl, cssText) {
  const fontUrls = new Set();
  const re = /url\((['"]?)([^)'"]+\.woff2?)\1\)/g;
  let match;
  while ((match = re.exec(cssText))) {
    try {
      fontUrls.add(new URL(match[2], new URL(stylesheetUrl, self.location.origin)).href);
    } catch {
      // URL de police invalide : ignorée.
    }
  }
  await Promise.allSettled(
    [...fontUrls].map(async (fontUrl) => {
      const res = await fetch(fontUrl, { cache: 'no-store' });
      if (res && res.ok) await cache.put(fontUrl, res.clone());
    })
  );
}

async function precacheOfflinePage(cache) {
  const response = await fetch(OFFLINE_URL, { cache: 'no-store' });
  if (!response || !response.ok) return;
  await cache.put(OFFLINE_URL, response.clone());
  const html = await response.text();

  const assetUrls = new Set();
  const re = /(?:href|src)="([^"]+)"/g;
  let match;
  while ((match = re.exec(html))) {
    const value = match[1];
    if (!value.startsWith('/_next/static/')) continue;
    if (!/\.(?:css|js)$/.test(value)) continue;
    assetUrls.add(value);
  }

  await Promise.allSettled(
    [...assetUrls].map(async (assetUrl) => {
      const res = await fetch(assetUrl, { cache: 'no-store' });
      if (!res || !res.ok) return;
      await cache.put(assetUrl, res.clone());
      if (assetUrl.endsWith('.css')) {
        await cacheStylesheetFonts(cache, assetUrl, await res.text());
      }
    })
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await Promise.allSettled(
        STATIC_PRECACHE.map(async (url) => {
          const res = await fetch(url, { cache: 'no-store' });
          if (res && res.ok) await cache.put(url, res.clone());
        })
      );
      await precacheOfflinePage(cache).catch(() => undefined);
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      );
      if (self.clients && typeof self.clients.claim === 'function') {
        await self.clients.claim();
      }
    })()
  );
});

async function handleNavigation(request) {
  // 🌐 Réseau d'abord : dès que le réseau revient, la navigation réelle passe.
  try {
    return await fetch(request);
  } catch {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    const offline = await cache.match(OFFLINE_URL);
    if (offline) return offline;
    return new Response(escapeFallbackHtml(), {
      status: 503,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }
}

async function handleStatic(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response && response.ok) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    const fallback = await cache.match(request, { ignoreSearch: true });
    if (fallback) return fallback;
    return new Response('', { status: 504, statusText: 'Offline asset' });
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname === '/sw.js') return;

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request));
    return;
  }
  if (isStaticAsset(url)) {
    event.respondWith(handleStatic(request));
  }
});
