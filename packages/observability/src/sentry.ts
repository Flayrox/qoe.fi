// =====================================================================
// 🪟 Sentry helpers — @qoe/observability
// =====================================================================
// 📖 Initialisation Sentry centralisée pour toutes les surfaces :
//    - initSentryServer : Next.js (server + edge) — apps/*/instrumentation.ts
//    - initSentryNode    : Node pur (route handlers Next.js, scripts)
//    - initSentryClient  : Next.js client — apps/*/sentry.client.config.ts
//    - sentryDsn         : résolution du DSN depuis l'environnement
//
// 🎯 Le DSN n'est JAMAIS commité en dur : lu depuis l'environnement.
//    - serveur/edge : `SENTRY_DSN`
//    - navigateur   : `NEXT_PUBLIC_SENTRY_DSN` — Next.js n'inline QUE les
//      variables `NEXT_PUBLIC_*` dans les bundles client ; sans elle,
//      `initSentryClient()` ne pouvait jamais s'initialiser en production.
//    Sans DSN (dev local), toutes les init deviennent des no-op silencieux.
//
// ⚠️ Le DSN est lu À L'EXÉCUTION, pas au chargement du module : un `.env`
//    chargé après l'import (scripts, tests, workers) était ignoré.
// =====================================================================

import { logger } from './logger';
import type { Breadcrumb, ErrorEvent } from '@sentry/nextjs';

type SentryNext = typeof import('@sentry/nextjs');
type RequestErrorArgs = Parameters<SentryNext['captureRequestError']>;

// En-têtes qui ne doivent jamais quitter l'infrastructure vers Sentry.
const SENSITIVE_HEADERS = new Set([
  'authorization',
  'cookie',
  'proxy-authorization',
  'set-cookie',
  'x-api-key',
  'x-qoe-internal-secret',
]);

// Paramètres de requête porteurs de jetons à usage unique.
const SENSITIVE_QUERY_KEYS = new Set([
  'access_token',
  'code',
  'invite',
  'key',
  'refresh_token',
  'secret',
  'signature',
  'state',
  'token',
]);

/** Masque les secrets connus dans un texte libre (message d'erreur, URL). */
export function redactSentryText(value: string): string {
  return value
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, '$1 [REDACTED]')
    .replace(/\bqoe_live_[A-Za-z0-9_-]+/g, 'qoe_live_[REDACTED]')
    .replace(/\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[JWT REDACTED]')
    .replace(
      /(^|[\s?&])((?:access_token|code|invite|key|refresh_token|secret|signature|state|token)=)[^&\s#]+/gi,
      '$1$2[REDACTED]'
    );
}

function redactQueryString(raw: string): string {
  if (!raw) return raw;
  return raw.replace(
    /(^|[?&])((?:access_token|code|invite|key|refresh_token|secret|signature|state|token)=)[^&\s#]*/gi,
    '$1$2[REDACTED]'
  );
}

/**
 * Scrube un événement Sentry avant envoi : en-têtes d'authentification, cookies,
 * jetons en query, e-mail/IP et secrets recopiés dans un message d'exception.
 * `sendDefaultPii: false` est la première barrière ; celle-ci couvre les données
 * que le SDK embarque malgré tout (request, breadcrumbs, messages).
 */
interface ScrubbableEvent {
  request?: {
    headers?: Record<string, string>;
    query_string?: unknown;
    url?: string;
    cookies?: unknown;
  };
  user?: { email?: string | null; ip_address?: string | null; username?: string | null };
  message?: string;
  exception?: { values?: Array<{ value?: string }> };
  spans?: Array<{ description?: string; data?: Record<string, unknown> }>;
}

function scrubCommon<T extends ScrubbableEvent>(event: T): T {
  if (event.request) {
    if (event.request.headers) {
      for (const key of Object.keys(event.request.headers)) {
        if (SENSITIVE_HEADERS.has(key.toLowerCase())) delete event.request.headers[key];
      }
    }
    const query = event.request.query_string;
    if (typeof query === 'string') {
      event.request.query_string = redactQueryString(query);
    } else if (query && typeof query === 'object' && !Array.isArray(query)) {
      for (const key of Object.keys(query)) {
        if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
          (query as Record<string, string>)[key] = '[REDACTED]';
        }
      }
    }
    if (event.request.url) event.request.url = redactSentryText(event.request.url);
    if (event.request.cookies) delete event.request.cookies;
  }
  if (event.user) {
    delete event.user.email;
    delete event.user.ip_address;
    delete event.user.username;
  }
  if (event.message) event.message = redactSentryText(event.message);
  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = redactSentryText(exception.value);
  }
  for (const span of event.spans ?? []) {
    if (span.description) span.description = redactSentryText(span.description);
    if (span.data) {
      for (const key of Object.keys(span.data)) {
        if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) span.data[key] = '[REDACTED]';
        else if (typeof span.data[key] === 'string') {
          span.data[key] = redactSentryText(span.data[key] as string);
        }
      }
    }
  }
  return event;
}

export function scrubSentryEvent(event: ErrorEvent): ErrorEvent {
  return scrubCommon(event);
}

/** Même scrub pour les transactions de performance (URLs, spans). */
export function scrubSentryTransaction<T extends ScrubbableEvent>(event: T): T {
  return scrubCommon(event);
}

/** Scrube les breadcrumbs (URL de fetch, messages) avant envoi. */
export function scrubSentryBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
  if (typeof breadcrumb.message === 'string') {
    breadcrumb.message = redactSentryText(breadcrumb.message);
  }
  if (breadcrumb.data) {
    for (const key of Object.keys(breadcrumb.data)) {
      if (SENSITIVE_HEADERS.has(key.toLowerCase()) || SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
        breadcrumb.data[key] = '[REDACTED]';
      } else if (typeof breadcrumb.data[key] === 'string') {
        breadcrumb.data[key] = redactSentryText(breadcrumb.data[key] as string);
      }
    }
  }
  return breadcrumb;
}

export function sentryDsn(): string | undefined {
  return process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN;
}

export function sentryEnabled(): boolean {
  return Boolean(sentryDsn());
}

/**
 * Initialise Sentry pour un environnement serveur Next.js
 * (appelé dans `instrumentation.ts` côté server/edge).
 *
 * ⚠️ Rend la promesse d'initialisation : `register()` doit l'attendre. Un
 * import dynamique lancé sans être attendu rendait la main avant que
 * `Sentry.init` n'ait tourné — les erreurs du tout début du démarrage
 * (chargement de config, première requête) n'étaient jamais capturées.
 */
export async function initSentryServer(dsn = sentryDsn()): Promise<void> {
  if (!dsn) return;
  try {
    // Import dynamique : évite de charger @sentry/nextjs dans les builds sans la dep.
    const Sentry = await import('@sentry/nextjs');
    Sentry.init({
      dsn,
      tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
      debug: false,
      sendDefaultPii: false,
      beforeSend: scrubSentryEvent,
      beforeSendTransaction: scrubSentryTransaction,
      beforeBreadcrumb: scrubSentryBreadcrumb,
    });
  } catch (error) {
    logger.error('sentry.server_init_failed', {
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * Rapporteur d'erreur de requête pour `instrumentation.ts` :
 *
 * ```ts
 * export const onRequestError = captureRequestError;
 * ```
 *
 * 📖 Next.js n'appelle `onRequestError` que si `instrumentation.ts` l'exporte :
 * sans lui, une erreur levée dans un Server Component, une Server Action ou un
 * route handler n'atteint jamais Sentry (elle n'existe que dans les logs du
 * conteneur). La signature est celle du SDK, volontairement reprise telle
 * quelle pour qu'un changement de contrat casse le typecheck.
 */
export async function captureRequestError(...args: RequestErrorArgs): Promise<void> {
  try {
    const Sentry = await import('@sentry/nextjs');
    await Sentry.captureRequestError(...args);
  } catch (error) {
    logger.error('sentry.request_error_failed', {
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * Initialise Sentry pour un serveur Node pur (route handlers, scripts).
 */
export function initSentryNode(dsn = sentryDsn()) {
  if (!dsn) return;
  void import('@sentry/node').then((Sentry) => {
    Sentry.init({
      dsn,
      tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
      debug: false,
      sendDefaultPii: false,
      beforeSend: scrubSentryEvent,
      beforeSendTransaction: scrubSentryTransaction,
      beforeBreadcrumb: scrubSentryBreadcrumb,
    });
  });
}

/**
 * Initialise Sentry côté client Next.js (replays inclus).
 * Le DSN vient de `NEXT_PUBLIC_SENTRY_DSN` (seule variable exposée au navigateur).
 */
export function initSentryClient(dsn = sentryDsn()) {
  if (!dsn) return;
  void import('@sentry/nextjs').then((Sentry) => {
    Sentry.init({
      dsn,
      tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
      debug: false,
      sendDefaultPii: false,
      beforeSend: scrubSentryEvent,
      beforeSendTransaction: scrubSentryTransaction,
      beforeBreadcrumb: scrubSentryBreadcrumb,
      replaysOnErrorSampleRate: 1.0,
      replaysSessionSampleRate: 0.1,
    });
  });
}
