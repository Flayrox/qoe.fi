// =====================================================================
// 📣 @qoe/config/announcement — annonce globale publique
// =====================================================================
// Lecture défensive de `GET /v1/home/announcement` pour les layouts publics.
// Le serveur Go reste la source de vérité (activation, validation des liens) ;
// ici on ne fait que refuser une charge utile malformée ou un lien dangereux,
// pour qu'une panne ou une valeur héritée ne casse jamais une page.
// =====================================================================

import { STATUS_PATH } from './service-status';

export type AnnouncementType = 'promo' | 'info' | 'warning' | 'critical';

export interface PublicAnnouncement {
  id: string;
  message: string;
  type: AnnouncementType;
  linkUrl?: string;
  linkText?: string;
  /** Date de publication AAAA-MM-JJ (optionnelle). */
  publishedAt?: string;
}

const ANNOUNCEMENT_TYPES: ReadonlySet<string> = new Set(['promo', 'info', 'warning', 'critical']);

// Chemins internes (jamais `//hote`) ou http(s) : même règle que le serveur.
export function isSafeAnnouncementLink(url: string): boolean {
  const value = url.trim();
  if (!value) return false;
  if (value.startsWith('/')) return !value.startsWith('//');
  return /^https?:\/\//i.test(value);
}

/**
 * Lien par défaut d'une annonce : les incidents (alerte / urgent) renvoient
 * vers la page d'état du service ; les nouveautés vers « Quoi de neuf ».
 * `landingUrl` permet aux publications (tenants) de viser la vitrine, qui
 * seule sert `/statut` et `/quoi-de-neuf`.
 */
export function resolveAnnouncementLink(input: {
  type?: AnnouncementType;
  linkUrl?: string;
  landingUrl?: string;
}): string {
  const explicit = input.linkUrl?.trim();
  if (explicit && isSafeAnnouncementLink(explicit)) return explicit;
  const base = (input.landingUrl ?? '').trim().replace(/\/+$/, '');
  const path =
    input.type === 'warning' || input.type === 'critical' ? STATUS_PATH : '/quoi-de-neuf';
  return base ? `${base}${path}` : path;
}

/** Date lisible et déterministe, ou null si la valeur est illisible. */
export function formatAnnouncementDate(
  value: string | undefined,
  locale: 'fr' | 'en'
): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed.length === 10 ? `${trimmed}T00:00:00Z` : trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(parsed);
  } catch {
    return null;
  }
}

function normalizeDate(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const parsed = new Date(trimmed.length === 10 ? `${trimmed}T00:00:00Z` : trimmed);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString().slice(0, 10);
}

/**
 * Valide la réponse JSON de l'API. Absente, inactive ou malformée → null.
 * Un lien non sûr est retiré (le message reste affichable).
 */
export function parsePublicAnnouncement(raw: unknown): PublicAnnouncement | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const id = typeof record.id === 'string' ? record.id.trim() : '';
  const message = typeof record.message === 'string' ? record.message.trim() : '';
  if (!id || !message) return null;

  const rawType = typeof record.type === 'string' ? record.type.trim() : '';
  const type: AnnouncementType = ANNOUNCEMENT_TYPES.has(rawType)
    ? (rawType as AnnouncementType)
    : 'promo';

  const linkUrlRaw = typeof record.linkUrl === 'string' ? record.linkUrl.trim() : '';
  const linkUrl = linkUrlRaw && isSafeAnnouncementLink(linkUrlRaw) ? linkUrlRaw : undefined;
  const linkTextRaw = linkUrl && typeof record.linkText === 'string' ? record.linkText.trim() : '';

  return {
    id,
    message,
    type,
    ...(linkUrl ? { linkUrl } : {}),
    ...(linkTextRaw ? { linkText: linkTextRaw } : {}),
    ...(normalizeDate(record.publishedAt)
      ? { publishedAt: normalizeDate(record.publishedAt) }
      : {}),
  };
}

export interface FetchPublicAnnouncementOptions {
  apiUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Lit l'annonce globale publique. Jamais d'exception : panne, timeout ou
 * absence d'URL API → null (aucune bannière, page intacte).
 */
export async function fetchPublicAnnouncement(
  options: FetchPublicAnnouncementOptions = {}
): Promise<PublicAnnouncement | null> {
  const rawBase = options.apiUrl ?? process.env.QOE_API_URL ?? '';
  const base = rawBase.trim().replace(/\/+$/, '');
  if (!base) return null;

  const doFetch = options.fetchImpl ?? fetch;
  try {
    const init: RequestInit & { cache: 'no-store' } = {
      cache: 'no-store',
      signal: AbortSignal.timeout(options.timeoutMs ?? 2500),
    };
    const res = await doFetch(`${base}/v1/home/announcement`, init);
    if (!res.ok) return null;
    return parsePublicAnnouncement(await res.json());
  } catch {
    return null;
  }
}
