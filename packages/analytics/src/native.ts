// =====================================================================
// 📊 Analytics natif — envoi direct vers Umami (mobile / Expo)
// =====================================================================
// Le web charge le script Umami first-party (`/_q/m.js`) qui poste vers
// `/_q/api/send`. Une app native n'a pas de page ni de script : elle envoie
// exactement le même contrat JSON au même endpoint (proxy first-party Umami
// `https://qoe.fi/_q/api/send` par défaut), avec :
//   - un identifiant d'appareil anonyme tiré au hasard et stocké localement
//     (`payload.id`, identifiant distinct Umami — jamais un compte, un email
//     ou un identifiant utilisateur) ;
//   - des chemins normalisés par motif de route (`/mobile/article/[slug]`),
//     sans requête, sans fragment, sans identifiant dans l'URL ;
//   - des données d'événement filtrées (aucune clé personnelle, chaînes
//     bornées) ;
//   - le respect du refus de suivi (`isDisabled`) avant chaque envoi.
//
// Module PUR (aucun import React Native / Next) : testable hors appareil.
// =====================================================================

export { classifyReadingStatus } from './reading';
export type { ReadingStatus } from './reading';

export const DEFAULT_ANALYTICS_HOSTNAME = 'qoe.fi';
export const ANALYTICS_EVENT_NAME_MAX = 50;
export const ANALYTICS_VALUE_MAX = 120;

export type AnalyticsEventData = Record<string, unknown>;

export interface UmamiPayload {
  website: string;
  hostname: string;
  url: string;
  id: string;
  title?: string;
  language?: string;
  screen?: string;
  referrer?: string;
  name?: string;
  data?: AnalyticsEventData;
}

export interface UmamiSendBody {
  type: 'event';
  payload: UmamiPayload;
}

export interface BuildUmamiBodyInput {
  websiteId: string;
  deviceId: string;
  url: string;
  hostname?: string;
  title?: string;
  language?: string;
  screen?: string;
  referrer?: string;
  /** Nom d'événement ; absent = vue de page (pageview). */
  event?: string;
  data?: AnalyticsEventData;
}

/** Clés qui ne doivent jamais sortir vers la mesure d'audience. */
const FORBIDDEN_DATA_KEY =
  /(e-?mail|token|password|userId|user_id|username|handle|auteur|author|content|text|name|ip)/i;

/** Débarrasse une URL de sa requête, de son fragment et des slashs en trop. */
function stripUrlNoise(raw: string): string {
  const withoutHash = raw.split('#')[0] ?? '';
  const withoutQuery = withoutHash.split('?')[0] ?? '';
  const collapsed = withoutQuery.replace(/\/{2,}/g, '/');
  const trimmed = collapsed.replace(/\/+$/, '');
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

/**
 * Normalise un chemin de route mobile vers un motif stable, sans données
 * personnelles ni identifiants : `/article/mon-slug` → `/mobile/article/[slug]`.
 */
export function normalizeMobileAnalyticsPath(pathname: string): string {
  const clean = stripUrlNoise(pathname || '/');
  const segments = clean.split('/').filter(Boolean);
  let normalized: string[] = segments;

  if (segments[0] === 'article' && segments.length >= 2) {
    normalized = ['article', '[slug]'];
  } else if (segments[0] === 'user' && segments.length >= 2) {
    normalized =
      segments[2] === 'follow' ? ['user', '[username]', 'follow'] : ['user', '[username]'];
  } else if (segments[0] === 'thought' && segments.length >= 2) {
    normalized = ['thought', '[id]'];
  } else if (segments[0] === 'conversation' && segments.length >= 2) {
    normalized = ['conversation', '[id]'];
  } else if (segments[0] === 'post' && segments.length >= 2) {
    normalized = segments[2] ? ['post', '[id]', '[kind]'] : ['post', '[id]'];
  } else if (segments[0] === 'legal' && segments.length >= 2) {
    normalized = ['legal', '[slug]'];
  }

  const suffix = normalized.length > 0 ? `/${normalized.join('/')}` : '';
  return `/mobile${suffix}`;
}

function sanitizeValue(value: unknown): string | number | boolean | undefined {
  if (typeof value === 'boolean' || typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value === 'string') {
    const compact = value.replace(/\s+/g, ' ').trim();
    if (!compact) return undefined;
    return compact.slice(0, ANALYTICS_VALUE_MAX);
  }
  return undefined;
}

/** Filtre les propriétés d'événement : aucune clé personnelle, valeurs simples. */
export function sanitizeAnalyticsData(data?: AnalyticsEventData): AnalyticsEventData | undefined {
  if (!data) return undefined;
  const out: AnalyticsEventData = {};
  for (const [key, raw] of Object.entries(data)) {
    if (!key || FORBIDDEN_DATA_KEY.test(key)) continue;
    const value = sanitizeValue(raw);
    if (value !== undefined) out[key] = value;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Construit le corps exact attendu par Umami `/api/send`. */
export function buildUmamiBody(input: BuildUmamiBodyInput): UmamiSendBody | null {
  const website = input.websiteId.trim();
  const deviceId = input.deviceId.trim();
  const url = stripUrlNoise(input.url || '/');
  if (!website || !deviceId || !url) return null;

  const payload: UmamiPayload = {
    website,
    hostname: (input.hostname || DEFAULT_ANALYTICS_HOSTNAME).trim() || DEFAULT_ANALYTICS_HOSTNAME,
    url,
    id: deviceId,
  };

  if (input.title?.trim()) payload.title = input.title.trim().slice(0, ANALYTICS_VALUE_MAX);
  if (input.language?.trim()) payload.language = input.language.trim().slice(0, 16);
  if (input.screen?.trim()) payload.screen = input.screen.trim().slice(0, 24);
  if (input.referrer?.trim())
    payload.referrer = input.referrer.trim().slice(0, ANALYTICS_VALUE_MAX);

  const eventName = input.event?.trim().slice(0, ANALYTICS_EVENT_NAME_MAX);
  if (eventName) {
    payload.name = eventName;
    const data = sanitizeAnalyticsData(input.data);
    if (data) payload.data = data;
  }

  return { type: 'event', payload };
}

/**
 * Génère un identifiant d'appareil anonyme (aucun lien avec un compte).
 * Utilise `crypto.randomUUID` s'il existe, sinon un tirage aléatoire.
 */
export function createAnonymousDeviceId(): string {
  const cryptoApi = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (cryptoApi?.randomUUID) {
    try {
      return `mob-${cryptoApi.randomUUID()}`;
    } catch {
      // repli ci-dessous
    }
  }
  const random = Math.random().toString(36).slice(2);
  const random2 = Math.random().toString(36).slice(2);
  return `mob-${Date.now().toString(36)}-${random}${random2}`;
}

/**
 * Traduit la décision serveur (`/v1/settings/consent`) en refus local.
 * Retourne null quand aucune décision n'est enregistrée (`updatedAt` vide).
 */
export function consentPrefersOptOut(
  prefs: { analytics?: boolean; updatedAt?: string } | null | undefined
): boolean | null {
  if (!prefs || !prefs.updatedAt) return null;
  return prefs.analytics === false;
}

export interface MobileAnalyticsOptions {
  /** Endpoint de collecte Umami (ex. https://qoe.fi/_q/api/send). */
  endpoint?: string;
  websiteId?: string;
  hostname?: string;
  language?: string;
  screen?: string;
  getDeviceId: () => string | null | Promise<string | null>;
  /** true = l'utilisateur ou la configuration refuse le suivi. */
  isDisabled: () => boolean | Promise<boolean>;
  fetchImpl?: typeof fetch;
}

export interface MobileAnalytics {
  trackPageview(path: string, options?: { title?: string }): Promise<void>;
  trackEvent(name: string, data?: AnalyticsEventData, options?: { path?: string }): Promise<void>;
}

/**
 * Client d'envoi mobile : jamais d'exception, jamais d'attente bloquante.
 * Tous les envois passent par `isDisabled()` (refus de suivi) avant le réseau.
 */
export function createMobileAnalytics(options: MobileAnalyticsOptions): MobileAnalytics {
  const endpoint = (options.endpoint ?? '').trim();
  const websiteId = (options.websiteId ?? '').trim();

  async function send(
    path: string,
    event?: string,
    data?: AnalyticsEventData,
    title?: string
  ): Promise<void> {
    if (!endpoint || !websiteId) return;
    try {
      if (await options.isDisabled()) return;
      const deviceId = await options.getDeviceId();
      if (!deviceId) return;
      const body = buildUmamiBody({
        websiteId,
        deviceId,
        url: normalizeMobileAnalyticsPath(path),
        hostname: options.hostname,
        language: options.language,
        screen: options.screen,
        event,
        data,
        title,
      });
      if (!body) return;
      const doFetch = options.fetchImpl ?? fetch;
      await doFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
      });
    } catch {
      // La mesure d'audience ne doit jamais casser un parcours.
    }
  }

  return {
    trackPageview(path, opts) {
      return send(path, undefined, undefined, opts?.title);
    },
    trackEvent(name, data, opts) {
      return send(opts?.path ?? '/', name, data);
    },
  };
}
