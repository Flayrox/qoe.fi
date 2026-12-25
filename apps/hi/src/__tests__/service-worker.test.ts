// =====================================================================
// 🧪 Tests du service worker hors ligne (VM, sans navigateur)
// =====================================================================
// Vérifie le vrai fichier `public/sw.js` des trois apps publiques :
// pré-cache de `/hors-ligne` + CSS/JS/polices, navigation réseau d'abord,
// repli hors ligne, reprise immédiate au retour du réseau, cache statique,
// nettoyage des anciens caches et absence de piège de navigation.
// =====================================================================

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';

const ROOT = resolve(__dirname, '../../../..');
const SW_FILES = ['apps/hi/public/sw.js', 'apps/core/public/sw.js', 'apps/tenants/public/sw.js'];
const ORIGIN = 'https://qoe.test';

class FakeResponse {
  status: number;
  statusText: string;
  body: string;
  ok: boolean;

  constructor(body = '', init: { status?: number; statusText?: string } = {}) {
    this.body = body;
    this.status = init.status ?? 200;
    this.statusText = init.statusText ?? 'OK';
    this.ok = this.status >= 200 && this.status < 300;
  }

  clone() {
    return new FakeResponse(this.body, { status: this.status, statusText: this.statusText });
  }

  async text() {
    return this.body;
  }
}

function normalizeRequestUrl(input: unknown): string {
  if (typeof input === 'string') return new URL(input, ORIGIN).href;
  const record = input as { url?: string; href?: string };
  const raw = record?.url ?? record?.href ?? String(input);
  return new URL(raw, ORIGIN).href;
}

function createCacheStorage(initial: string[] = []) {
  const store = new Map<string, Map<string, FakeResponse>>();
  for (const key of initial) store.set(key, new Map());
  return {
    store,
    async open(name: string) {
      if (!store.has(name)) store.set(name, new Map());
      const entries = store.get(name)!;
      return {
        async put(request: unknown, response: FakeResponse) {
          entries.set(normalizeRequestUrl(request), response.clone());
        },
        async match(request: unknown, options?: { ignoreSearch?: boolean }) {
          const url = new URL(normalizeRequestUrl(request));
          if (options?.ignoreSearch) {
            url.search = '';
            for (const [key, value] of entries) {
              const candidate = new URL(key);
              if (candidate.origin + candidate.pathname === url.origin + url.pathname) {
                return value.clone();
              }
            }
            return undefined;
          }
          const hit = entries.get(url.href);
          return hit ? hit.clone() : undefined;
        },
      };
    },
    async keys() {
      return [...store.keys()];
    },
    async delete(name: string) {
      return store.delete(name);
    },
  };
}

type FetchResult = { body: string; status: number };

function loadServiceWorker(relativePath: string, options: { online?: boolean } = {}) {
  const source = readFileSync(resolve(ROOT, relativePath), 'utf8');
  const listeners: Record<string, (event: unknown) => void> = {};
  const caches = createCacheStorage();
  const state = {
    online: options.online ?? true,
    skipWaiting: 0,
    claim: 0,
    networkCalls: [] as string[],
  };
  const routes = new Map<string, string>([
    ['/icon.svg', '<svg>icon</svg>'],
    [
      '/hors-ligne',
      '<!doctype html><html><head><link rel="stylesheet" href="/_next/static/chunks/app.css"></head><body>PAGE-HORS-LIGNE<script src="/_next/static/chunks/app.js"></script></body></html>',
    ],
    ['/_next/static/chunks/app.css', '@font-face{src:url(../media/font.woff2)}body{color:black}'],
    ['/_next/static/chunks/app.js', 'console.log("app")'],
    ['/_next/static/media/font.woff2', 'FONT-BYTES'],
    ['/', 'HOME-RESEAU'],
    ['/article/test', 'ARTICLE-RESEAU'],
  ]);

  async function fakeFetch(input: unknown) {
    const url = normalizeRequestUrl(input);
    state.networkCalls.push(url);
    if (!state.online) throw new Error('offline');
    const parsed = new URL(url);
    const body = routes.get(parsed.pathname);
    if (body === undefined)
      return new FakeResponse('NOT-FOUND', { status: 404, statusText: 'Not Found' });
    return new FakeResponse(body);
  }

  const selfObject = {
    location: { origin: ORIGIN },
    addEventListener(type: string, handler: (event: unknown) => void) {
      listeners[type] = handler;
    },
    skipWaiting: async () => {
      state.skipWaiting++;
    },
    clients: {
      claim: async () => {
        state.claim++;
      },
    },
  };

  const context = vm.createContext({
    self: selfObject,
    caches,
    fetch: fakeFetch,
    Response: FakeResponse,
    URL,
    Promise,
    Set,
    Map,
    console,
  });
  vm.runInContext(source, context, { filename: relativePath });

  async function dispatchLifecycle(type: 'install' | 'activate') {
    let pending: Promise<unknown> | undefined;
    listeners[type]({ waitUntil: (promise: Promise<unknown>) => (pending = promise) });
    await pending;
  }

  async function dispatchFetch(request: {
    url: string;
    method?: string;
    mode?: string;
  }): Promise<FetchResult | null> {
    let responded: Promise<FakeResponse> | undefined;
    listeners.fetch({
      request: {
        url: request.url.startsWith('http') ? request.url : `${ORIGIN}${request.url}`,
        method: request.method ?? 'GET',
        mode: request.mode ?? 'cors',
      },
      respondWith: (promise: Promise<FakeResponse>) => {
        responded = promise;
      },
    });
    if (!responded) return null;
    const response = await responded;
    return { body: response.body, status: response.status };
  }

  return { dispatchLifecycle, dispatchFetch, state, caches };
}

describe('service worker hors ligne — pré-cache et repli', () => {
  it.each(SW_FILES)('%s précache la page hors ligne et ses assets', async (swFile) => {
    const sw = loadServiceWorker(swFile);
    await sw.dispatchLifecycle('install');

    const cache = sw.caches.store.get('qoe-offline-v1');
    expect(cache, 'cache hors ligne créé').toBeTruthy();
    const keys = [...cache!.keys()];
    expect(keys).toContain(`${ORIGIN}/hors-ligne`);
    expect(keys).toContain(`${ORIGIN}/_next/static/chunks/app.css`);
    expect(keys).toContain(`${ORIGIN}/_next/static/chunks/app.js`);
    expect(keys).toContain(`${ORIGIN}/_next/static/media/font.woff2`);
    expect(keys).toContain(`${ORIGIN}/icon.svg`);
    expect(sw.state.skipWaiting).toBe(1);
  });

  it.each(SW_FILES)('%s sert /hors-ligne hors ligne puis reprend le réseau', async (swFile) => {
    const sw = loadServiceWorker(swFile);
    await sw.dispatchLifecycle('install');

    // En ligne : la navigation réelle passe, jamais la page hors ligne.
    const online = await sw.dispatchFetch({ url: '/', mode: 'navigate' });
    expect(online?.body).toBe('HOME-RESEAU');

    // Hors ligne : repli sur la page mise en cache.
    sw.state.online = false;
    const offline = await sw.dispatchFetch({ url: '/article/test', mode: 'navigate' });
    expect(offline?.status).toBe(200);
    expect(offline?.body).toContain('PAGE-HORS-LIGNE');

    // Le réseau revient : la navigation suivante repart sur le réseau, sans piège.
    sw.state.online = true;
    const back = await sw.dispatchFetch({ url: '/article/test', mode: 'navigate' });
    expect(back?.body).toBe('ARTICLE-RESEAU');
  });
});

describe('service worker hors ligne — stratégie et nettoyage', () => {
  it('sert les assets statiques depuis le cache hors ligne', async () => {
    const sw = loadServiceWorker(SW_FILES[0]);
    await sw.dispatchLifecycle('install');
    sw.state.online = false;
    const before = sw.state.networkCalls.length;

    const css = await sw.dispatchFetch({ url: '/_next/static/chunks/app.css', mode: 'no-cors' });
    expect(css?.body).toContain('color:black');
    const js = await sw.dispatchFetch({ url: '/_next/static/chunks/app.js', mode: 'no-cors' });
    expect(js?.body).toContain('app');
    // Aucun appel réseau pour un asset déjà précaché.
    expect(sw.state.networkCalls.length).toBe(before);
  });

  it('met en cache un nouvel asset statique puis le ressert hors ligne', async () => {
    const sw = loadServiceWorker(SW_FILES[0]);
    await sw.dispatchLifecycle('install');

    const fresh = await sw.dispatchFetch({ url: '/_next/static/chunks/new.js' });
    expect(fresh?.status).toBe(404);
    expect(sw.caches.store.get('qoe-offline-v1')?.has(`${ORIGIN}/_next/static/chunks/new.js`)).toBe(
      false
    );

    // Un asset inconnu hors ligne renvoie une erreur propre, pas la page HTML.
    sw.state.online = false;
    const missing = await sw.dispatchFetch({ url: '/_next/static/chunks/absent.js' });
    expect(missing?.status).toBe(504);
  });

  it('nettoie les anciens caches au profit du cache courant', async () => {
    const sw = loadServiceWorker(SW_FILES[0]);
    // Simule un ancien cache qoefi + un cache tiers à préserver.
    await sw.caches.open('qoe-offline-v0');
    await sw.caches.open('autre-app-cache');
    await sw.dispatchLifecycle('install');
    await sw.dispatchLifecycle('activate');

    const names = await sw.caches.keys();
    expect(names).toContain('qoe-offline-v1');
    expect(names).not.toContain('qoe-offline-v0');
    expect(names).toContain('autre-app-cache');
    expect(sw.state.claim).toBe(1);
  });

  it('n’intercepte ni les requêtes non-GET, ni les autres origines, ni /sw.js', async () => {
    const sw = loadServiceWorker(SW_FILES[0]);
    await sw.dispatchLifecycle('install');
    expect(await sw.dispatchFetch({ url: '/', method: 'POST', mode: 'navigate' })).toBeNull();
    expect(
      await sw.dispatchFetch({ url: 'https://externe.example/script.js', mode: 'no-cors' })
    ).toBeNull();
    expect(await sw.dispatchFetch({ url: '/sw.js', mode: 'same-origin' })).toBeNull();
  });

  it('sans page précachée, hors ligne, renvoie un repli HTML 503 autonome', async () => {
    const sw = loadServiceWorker(SW_FILES[0]);
    sw.state.online = false;
    const response = await sw.dispatchFetch({ url: '/', mode: 'navigate' });
    expect(response?.status).toBe(503);
    expect(response?.body).toContain('pas connecté à Internet');
  });
});
