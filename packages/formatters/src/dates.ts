// =====================================================================
// 📅 dates.ts — Formatage temporel unifié (relatif & absolu)
// =====================================================================

import { i18n } from '@lingui/core';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseDate(input: string | Date): Date | null {
  if (typeof input === 'string') {
    // « 2026-08-17 » est une date civile, pas un instant : `new Date()` la
    // lisait comme minuit UTC et l'affichait le 16 à New York. On la construit
    // à minuit **local**, seul sens stable quel que soit le fuseau.
    const match = DATE_ONLY.exec(input.trim());
    if (match) {
      const [, year, month, day] = match;
      const value = new Date(Number(year), Number(month) - 1, Number(day));
      const exact =
        value.getFullYear() === Number(year) &&
        value.getMonth() === Number(month) - 1 &&
        value.getDate() === Number(day);
      return exact ? value : null;
    }
  }

  const d = typeof input === 'string' ? new Date(input) : input;
  if (!d || Number.isNaN(d.getTime())) {
    return null;
  }
  return d;
}

/**
 * Date absolue longue localisée, ex. « 17 août 2026 à 14:32 ».
 */
export function niceDate(iso: string | Date): string {
  return formatDate(iso, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Date courte absolue localisée, ex. « 17 août 2026 ».
 */
export function niceDateShort(iso: string | Date): string {
  return formatDate(iso);
}

/**
 * Format Twitter / X pour le détail d'un post : « 18:19 · 18/08/2026 ».
 */
export function formatPostDetailDate(iso: string | Date): string {
  const date = parseDate(iso);
  if (!date) return typeof iso === 'string' ? iso : '';

  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${hours}:${minutes} · ${day}/${month}/${year}`;
}

/**
 * Temps relatif « à la Bluesky » :
 * - < 1m  → « Maintenant »
 * - < 1h  → « 5m »
 * - < 1j  → « 2h »
 * - < 7j  → « 3j »
 * - sinon → date courte (« 17 août 2026 »)
 *
 * `now` est injectable pour des tests déterministes.
 */
export function timeAgo(iso: string | Date, now: number = Date.now()): string {
  const date = parseDate(iso);
  if (!date) return typeof iso === 'string' ? iso : '';

  const timestamp = date.getTime();
  const diff = now - timestamp;

  if (diff < 0 || diff < MINUTE) return 'Maintenant';
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)}m`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)}h`;
  if (diff < 7 * DAY) return `${Math.floor(diff / DAY)}j`;
  return niceDateShort(date);
}

const SAME_YEAR_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  day: 'numeric',
  month: 'short',
};

const TIME_24H_OPTIONS: Intl.DateTimeFormatOptions = {
  hour: '2-digit',
  minute: '2-digit',
};

const TIME_12H_OPTIONS: Intl.DateTimeFormatOptions = {
  hour: 'numeric',
  minute: '2-digit',
};

function isEnglishLocale(locale: string): boolean {
  return /^en(?:[-_]|$)/i.test(locale.trim());
}

function isEnglish12hLocale(locale: string): boolean {
  return /^en(?:[-_](?!gb\b).*|$)/i.test(locale.trim());
}

export interface TimeAgoCompactOptions {
  /** Locale cible (défaut : `i18n.locale || 'fr'`). */
  locale?: string;
  /** Horodatage de référence en ms (injectable pour des tests déterministes). */
  now?: number;
}

/**
 * Temps relatif ultra-compact pour les flux mobiles (pensées, réponses, notifs) :
 * - `< 1 min` (ou futur) → `à l’inst.` (FR) / `now` (EN)
 * - `< 1 h`             → `2m`
 * - `< 24 h`            → `4h`
 * - `< 7 j`             → `3j` (FR) / `3d` (EN)
 * - même année          → `12 avr.` (FR) / `Apr 12` (EN)
 * - autre année         → `12 avr. 2025` (FR) / `Apr 12, 2025` (EN)
 */
export function timeAgoCompact(iso: string | Date, options: TimeAgoCompactOptions = {}): string {
  const date = parseDate(iso);
  if (!date) return typeof iso === 'string' ? iso : '';

  const locale = options.locale?.trim() || i18n.locale || 'fr';
  const now =
    typeof options.now === 'number' && Number.isFinite(options.now) ? options.now : Date.now();
  const diff = now - date.getTime();
  const english = isEnglishLocale(locale);

  if (diff < 0 || diff < MINUTE) return english ? 'now' : 'à l’inst.';
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)}m`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)}h`;
  if (diff < 7 * DAY) return `${Math.floor(diff / DAY)}${english ? 'd' : 'j'}`;

  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return sameYear
    ? formatDate(date, SAME_YEAR_DATE_OPTIONS, locale)
    : formatDate(date, DEFAULT_DATE_OPTIONS, locale);
}

/**
 * Format localisé pour le détail d'un post focus :
 * - FR : `18:19 · 18 août 2026`
 * - EN : `6:19 PM · Aug 18, 2026`
 *
 * Complète `formatPostDetailDate` sans modifier son format historique web.
 */
export function formatPostDetailDateLocalized(
  iso: string | Date,
  locale: string = i18n.locale || 'fr'
): string {
  const date = parseDate(iso);
  if (!date) return typeof iso === 'string' ? iso : '';

  const resolvedLocale = locale?.trim() || i18n.locale || 'fr';
  const timeOptions = isEnglish12hLocale(resolvedLocale) ? TIME_12H_OPTIONS : TIME_24H_OPTIONS;
  const timePart = formatDate(date, timeOptions, resolvedLocale);
  const datePart = formatDate(date, DEFAULT_DATE_OPTIONS, resolvedLocale);
  return `${timePart} · ${datePart}`;
}

/** Options par défaut d'une date lisible : « 17 août 2026 » / « Aug 17, 2026 ». */
export const DEFAULT_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
};

const localizedDateFormats = new Map<string, Intl.DateTimeFormat | null>();
const LOCALIZED_DATE_LIMIT = 64;

/**
 * Date localisée selon la langue active (Lingui), sans reconstruire un
 * `toLocaleDateString('fr-FR')` à chaque surface.
 *
 * - `fr` par défaut tant que la locale n'est pas activée ;
 * - la locale peut être forcée pour un rendu serveur ou un test ;
 * - une entrée illisible rend une chaîne vide (ou la chaîne d'origine) au
 *   lieu d'un « Invalid Date » affiché à l'écran.
 */
export function formatDate(
  input: string | Date,
  options: Intl.DateTimeFormatOptions = DEFAULT_DATE_OPTIONS,
  locale: string = i18n.locale || 'fr'
): string {
  const date = parseDate(input);
  if (!date) return typeof input === 'string' ? input : '';

  const key = `${locale}|${JSON.stringify(options)}`;
  let formatter = localizedDateFormats.get(key);
  if (formatter === undefined) {
    try {
      formatter = new Intl.DateTimeFormat(locale, options);
    } catch {
      formatter = null;
    }
    if (localizedDateFormats.size >= LOCALIZED_DATE_LIMIT) localizedDateFormats.clear();
    localizedDateFormats.set(key, formatter);
  }

  // Une locale inconnue ne doit pas casser la page : on retombe sur le
  // français, la langue de référence du produit.
  if (!formatter) {
    try {
      formatter = new Intl.DateTimeFormat('fr', options);
    } catch {
      return typeof input === 'string' ? input : '';
    }
  }

  return formatter.format(date);
}

/** Fuseau de référence des dates de facturation (produit français). */
export const DEFAULT_TIME_ZONE = 'Europe/Paris';

const DATE_TIME_FORMAT_LIMIT = 32;
const dateTimeFormats = new Map<string, Intl.DateTimeFormat>();

/** Formateur date+heure mémoïsé (locale × fuseau). */
function getDateTimeFormatter(locale: string, timeZone: string): Intl.DateTimeFormat | null {
  const key = `${locale}|${timeZone}`;
  const cached = dateTimeFormats.get(key);
  if (cached) return cached;

  try {
    const formatter = new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone,
    });
    if (dateTimeFormats.size >= DATE_TIME_FORMAT_LIMIT) dateTimeFormats.clear();
    dateTimeFormats.set(key, formatter);
    return formatter;
  } catch {
    return null;
  }
}

/**
 * Formate une date de transaction au format français (jour, mois court, heure).
 *
 * `timeZone` est **explicite** et vaut `Europe/Paris` par défaut : suivre le
 * fuseau ambiant faisait diverger le rendu serveur (UTC) du rendu client
 * (Paris) — « 17 août 2026, 22:30 » contre « 18 août 2026, 00:30 » — donc un
 * mismatch d'hydratation React dès qu'un composant client était prérendu.
 */
export function formatTransactionDate(
  dateInput: string | Date,
  locale: string = 'fr-FR',
  timeZone: string = DEFAULT_TIME_ZONE
): string {
  const date = parseDate(dateInput);
  if (!date) return '';

  const formatter = getDateTimeFormatter(locale, timeZone);
  if (!formatter) return niceDate(date);

  return formatter.format(date);
}

const dateTimeCache = new Map<string, Intl.DateTimeFormat | null>();
const DATE_TIME_CACHE_LIMIT = 64;

/**
 * Date et heure locales (ex. « 17 août 2026, 14:32 ») avec options
 * personnalisables. Une entrée vide ou invalide rend une chaîne vide :
 * l'appelant décide du tiret ou du libellé de repli.
 */
export function formatDateTime(
  input: string | Date | null | undefined,
  options: Intl.DateTimeFormatOptions = {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  },
  locale = 'fr-FR'
): string {
  if (input === null || input === undefined || input === '') return '';
  const date = parseDate(input);
  if (!date) return '';
  const key = `${locale}|${JSON.stringify(options)}`;
  let formatter = dateTimeCache.get(key);
  if (formatter === undefined) {
    try {
      formatter = new Intl.DateTimeFormat(locale, options);
    } catch {
      formatter = null;
    }
    if (dateTimeCache.size >= DATE_TIME_CACHE_LIMIT) dateTimeCache.clear();
    dateTimeCache.set(key, formatter);
  }
  return formatter ? formatter.format(date) : '';
}
