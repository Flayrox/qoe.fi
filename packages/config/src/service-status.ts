// =====================================================================
// 🩺 @qoe/config/service-status — état public, maintenance, mode hors ligne
// =====================================================================
// Tout est piloté par variable d'environnement ou contenu statique : la
// plateforme ne dépend d'aucun service de statut externe. Les helpers sont
// purs pour être testables sans serveur ni navigateur.
// =====================================================================

export type ApiStatus = 'operational' | 'degraded' | 'unavailable';

export const STATUS_PATH = '/statut';
export const MAINTENANCE_PATH = '/maintenance';
export const OFFLINE_PATH = '/hors-ligne';

/** Un corps `/healthz` lisible vaut `ok` ; tout le reste est dégradé. */
export function parseApiStatus(raw: unknown): ApiStatus {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'degraded';
  const record = raw as Record<string, unknown>;
  return record.status === 'ok' ? 'operational' : 'degraded';
}

export interface CheckApiStatusOptions {
  apiUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Sonde `/healthz` avec délai borné. Jamais d'exception : la page /statut
 * doit toujours s'afficher, même quand l'API ne répond pas.
 */
export async function checkApiStatus(options: CheckApiStatusOptions = {}): Promise<ApiStatus> {
  const base = (options.apiUrl ?? process.env.QOE_API_URL ?? '').trim().replace(/\/+$/, '');
  if (!base) return 'unavailable';

  const doFetch = options.fetchImpl ?? fetch;
  try {
    const init: RequestInit & { cache: 'no-store' } = {
      cache: 'no-store',
      signal: AbortSignal.timeout(options.timeoutMs ?? 3000),
    };
    const res = await doFetch(`${base}/healthz`, init);
    if (!res.ok) return 'degraded';
    return parseApiStatus(await res.json());
  } catch {
    return 'unavailable';
  }
}

// ─── Maintenance ─────────────────────────────────────────────────────

const TRUTHY = new Set(['1', 'true', 'on', 'yes']);

export interface MaintenanceConfig {
  enabled: boolean;
  message?: string;
  until?: string;
}

export function isMaintenanceModeEnabled(
  env: Record<string, string | undefined> = process.env
): boolean {
  return TRUTHY.has((env.QOE_MAINTENANCE_MODE ?? '').trim().toLowerCase());
}

function normalizeUntil(value: string | undefined): string | undefined {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return undefined;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString();
}

/**
 * Lit la configuration de maintenance depuis l'environnement :
 *   QOE_MAINTENANCE_MODE=1
 *   QOE_MAINTENANCE_MESSAGE="..." (optionnel, 500 caractères max)
 *   QOE_MAINTENANCE_UNTIL="2026-12-31T10:00:00Z" (optionnel)
 */
export function parseMaintenanceConfig(
  env: Record<string, string | undefined> = process.env
): MaintenanceConfig {
  const enabled = isMaintenanceModeEnabled(env);
  const rawMessage = (env.QOE_MAINTENANCE_MESSAGE ?? '').trim();
  const message = rawMessage ? rawMessage.slice(0, 500) : undefined;
  const until = normalizeUntil(env.QOE_MAINTENANCE_UNTIL);
  return {
    enabled,
    ...(message ? { message } : {}),
    ...(until ? { until } : {}),
  };
}

// Ce qui reste accessible pendant une maintenance : la page de maintenance
// elle-même, le statut public, la vitrine éditoriale, les documents légaux,
// le support et les ressources techniques (assets, santé, auth, API).
const MAINTENANCE_BYPASS_PREFIXES = [
  '/maintenance',
  '/hors-ligne',
  '/statut',
  '/quoi-de-neuf',
  '/legal',
  '/support',
  '/auth',
  '/api',
  '/_next',
  '/healthz',
];

const MAINTENANCE_BYPASS_EXACT = new Set([
  '/robots.txt',
  '/sitemap.xml',
  '/favicon.ico',
  '/icon.svg',
]);

const STATIC_FILE_PATTERN =
  /\.(?:ico|png|jpe?g|gif|svg|webp|avif|css|js|mjs|map|json|txt|xml|woff2?|ttf|eot)$/i;

/** Vrai si la requête doit continuer à répondre normalement en maintenance. */
export function shouldBypassMaintenance(pathname: string): boolean {
  const path = (pathname || '/').trim() || '/';
  if (MAINTENANCE_BYPASS_EXACT.has(path)) return true;
  for (const prefix of MAINTENANCE_BYPASS_PREFIXES) {
    if (path === prefix || path.startsWith(`${prefix}/`)) return true;
  }
  return STATIC_FILE_PATTERN.test(path);
}
