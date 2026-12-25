// =====================================================================
// 🗓️ AGENDA ÉDITORIAL — source de vérité partagée (config, UI, SDK, studio)
// =====================================================================
// Types, défauts, validation et calculs de calendrier (fuseau horaire, début
// de semaine, grille mois/semaine, conversion heure locale → UTC).
// Aucune dépendance React : utilisable côté serveur, client et tests.
// =====================================================================

export type AgendaView = 'month' | 'week';
export type AgendaWeekStart = 0 | 1 | 6;
export type AgendaItemKind = 'article' | 'thought' | 'idea' | 'deadline';
export type AgendaItemState = 'draft' | 'scheduled' | 'published' | 'idea' | 'deadline';

export interface AgendaPreferences {
  publisherId?: string;
  timezone: string;
  weekStart: AgendaWeekStart;
  defaultView: AgendaView;
}

export interface AgendaItem {
  id: string;
  kind: AgendaItemKind;
  state: AgendaItemState;
  title: string;
  excerpt?: string;
  date: string;
  scheduledAt?: string | null;
  publishedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  publisherId: string;
  publisherName: string;
  publisherType: string;
  /** Statut brut de l'article ou de la pensée (ex. `DRAFT`, `SCHEDULED`, `PUBLISHED`). */
  status?: string;
  notes?: string | null;
  dueAt?: string | null;
}

export interface AgendaPublication {
  id: string;
  name: string;
  type: string;
}

export interface AgendaPayload {
  items: AgendaItem[];
  publications: AgendaPublication[];
  preferences: AgendaPreferences;
}

export interface CivilDate {
  year: number;
  /** Mois de 1 à 12. */
  month: number;
  day: number;
}

export const AGENDA_DEFAULT_TIMEZONE = 'Europe/Paris';
export const AGENDA_DEFAULT_WEEK_START: AgendaWeekStart = 1;
export const AGENDA_DEFAULT_VIEW: AgendaView = 'month';

export const DEFAULT_AGENDA_PREFERENCES: AgendaPreferences = {
  timezone: AGENDA_DEFAULT_TIMEZONE,
  weekStart: AGENDA_DEFAULT_WEEK_START,
  defaultView: AGENDA_DEFAULT_VIEW,
};

export const AGENDA_WEEK_STARTS: readonly AgendaWeekStart[] = [1, 0, 6];
export const AGENDA_VIEWS: readonly AgendaView[] = ['month', 'week'];

/**
 * Fuseaux proposés en priorité dans les réglages (le reste de la liste vient
 * d'`Intl.supportedValuesOf('timeZone')` quand le moteur le supporte).
 */
export const AGENDA_COMMON_TIMEZONES: readonly string[] = [
  'Europe/Paris',
  'Europe/London',
  'Europe/Brussels',
  'Europe/Geneva',
  'Europe/Madrid',
  'Europe/Berlin',
  'Europe/Rome',
  'Europe/Lisbon',
  'Africa/Casablanca',
  'Africa/Dakar',
  'Africa/Abidjan',
  'America/Montreal',
  'America/New_York',
  'America/Los_Angeles',
  'America/Sao_Paulo',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
  'UTC',
];

export function listAgendaTimezones(): string[] {
  try {
    const intl = Intl as typeof Intl & { supportedValuesOf?: (key: string) => string[] };
    const supported = intl.supportedValuesOf?.('timeZone');
    if (Array.isArray(supported) && supported.length > 0) {
      return supported;
    }
  } catch {
    // Moteur sans supportedValuesOf : on retombe sur la liste commune.
  }
  return [...AGENDA_COMMON_TIMEZONES];
}

export function isValidAgendaTimezone(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const timezone = value.trim();
  if (!timezone || timezone.length > 64) return false;
  try {
    new Intl.DateTimeFormat('fr', { timeZone: timezone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function isAgendaWeekStart(value: unknown): value is AgendaWeekStart {
  return value === 0 || value === 1 || value === 6;
}

export function isAgendaView(value: unknown): value is AgendaView {
  return value === 'month' || value === 'week';
}

/** Normalise des préférences partielles ou invalides vers des valeurs sûres. */
export function normalizeAgendaPreferences(
  input?: Partial<AgendaPreferences> | null
): AgendaPreferences {
  const timezone =
    typeof input?.timezone === 'string' && isValidAgendaTimezone(input.timezone)
      ? input.timezone.trim()
      : AGENDA_DEFAULT_TIMEZONE;
  const weekStart = isAgendaWeekStart(input?.weekStart)
    ? input.weekStart
    : AGENDA_DEFAULT_WEEK_START;
  const defaultView = isAgendaView(input?.defaultView) ? input.defaultView : AGENDA_DEFAULT_VIEW;
  return {
    ...(typeof input?.publisherId === 'string' && input.publisherId
      ? { publisherId: input.publisherId }
      : {}),
    timezone,
    weekStart,
    defaultView,
  };
}

// ── Dates civiles (sans heure, sans décalage) ──────────────────────────

function toDate(input: string | Date): Date | null {
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : input;
  }
  if (typeof input !== 'string' || !input.trim()) return null;
  const parsed = new Date(input);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function zonedParts(date: Date, timeZone: string) {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    const parts = formatter.formatToParts(date);
    const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? NaN);
    const year = get('year');
    const month = get('month');
    const day = get('day');
    const hour = get('hour');
    const minute = get('minute');
    if ([year, month, day, hour, minute].some((n) => Number.isNaN(n))) return null;
    return { year, month, day, hour, minute };
  } catch {
    return null;
  }
}

/** Date civile d'un instant dans un fuseau donné (par défaut Europe/Paris). */
export function toCivilDate(
  input: string | Date,
  timeZone: string = AGENDA_DEFAULT_TIMEZONE
): CivilDate | null {
  const date = toDate(input);
  if (!date) return null;
  const parts = zonedParts(date, timeZone);
  if (!parts) return null;
  return { year: parts.year, month: parts.month, day: parts.day };
}

export function civilDateKey(date: CivilDate): string {
  const month = String(date.month).padStart(2, '0');
  const day = String(date.day).padStart(2, '0');
  return `${String(date.year).padStart(4, '0')}-${month}-${day}`;
}

export function parseCivilDateKey(key: string): CivilDate | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/** Clé `YYYY-MM-DD` d'un instant dans le fuseau de l'agenda. */
export function agendaDateKey(
  input: string | Date,
  timeZone: string = AGENDA_DEFAULT_TIMEZONE
): string | null {
  const civil = toCivilDate(input, timeZone);
  return civil ? civilDateKey(civil) : null;
}

export function addCivilDays(date: CivilDate, days: number): CivilDate {
  const next = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return {
    year: next.getUTCFullYear(),
    month: next.getUTCMonth() + 1,
    day: next.getUTCDate(),
  };
}

/** Jour de la semaine (0 = dimanche … 6 = samedi). */
export function civilWeekday(date: CivilDate): number {
  return new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay();
}

export function daysInAgendaMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addAgendaMonths(
  year: number,
  month: number,
  delta: number
): { year: number; month: number } {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (((index % 12) + 12) % 12) + 1 };
}

export function startOfAgendaWeek(date: CivilDate, weekStart: AgendaWeekStart): CivilDate {
  const diff = (civilWeekday(date) - weekStart + 7) % 7;
  return addCivilDays(date, -diff);
}

/** Les 7 jours de la semaine contenant `date`, dans l'ordre du début de semaine. */
export function buildAgendaWeek(date: CivilDate, weekStart: AgendaWeekStart): CivilDate[] {
  const start = startOfAgendaWeek(date, weekStart);
  return Array.from({ length: 7 }, (_, index) => addCivilDays(start, index));
}

/** Grille du mois : 6 semaines (42 jours) commençant au début de semaine. */
export function buildAgendaMonthGrid(
  year: number,
  month: number,
  weekStart: AgendaWeekStart
): CivilDate[] {
  const start = startOfAgendaWeek({ year, month, day: 1 }, weekStart);
  return Array.from({ length: 42 }, (_, index) => addCivilDays(start, index));
}

/**
 * Convertit une date civile + heure locale (`HH:mm`) dans un fuseau vers
 * l'instant UTC correspondant. Retourne `null` si la date/heure est invalide
 * ou n'existe pas dans ce fuseau (passage à l'heure d'été).
 */
export function zonedDateTimeToUtc(
  dateKey: string,
  time: string,
  timeZone: string = AGENDA_DEFAULT_TIMEZONE
): Date | null {
  const civil = parseCivilDateKey(dateKey);
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!civil || !match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;

  const wanted = Date.UTC(civil.year, civil.month - 1, civil.day, hour, minute);
  let guess = wanted;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = zonedParts(new Date(guess), timeZone);
    if (!parts) return null;
    const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
    const diff = wanted - asUtc;
    if (diff === 0) return new Date(guess);
    guess += diff;
  }
  const finalParts = zonedParts(new Date(guess), timeZone);
  if (!finalParts) return null;
  const finalAsUtc = Date.UTC(
    finalParts.year,
    finalParts.month - 1,
    finalParts.day,
    finalParts.hour,
    finalParts.minute
  );
  return finalAsUtc === wanted ? new Date(guess) : null;
}

/** Heure locale `HH:mm` d'un instant dans un fuseau. */
export function agendaTimeValue(
  input: string | Date,
  timeZone: string = AGENDA_DEFAULT_TIMEZONE
): string | null {
  const date = toDate(input);
  if (!date) return null;
  const parts = zonedParts(date, timeZone);
  if (!parts) return null;
  return `${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`;
}

/** Date `Date` à midi UTC pour formater une date civile sans décalage de fuseau. */
export function civilDateToUtcNoon(date: CivilDate): Date {
  return new Date(Date.UTC(date.year, date.month - 1, date.day, 12));
}

export function formatAgendaCivilDate(
  date: CivilDate,
  locale: string,
  options: Intl.DateTimeFormatOptions
): string {
  try {
    return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(
      civilDateToUtcNoon(date)
    );
  } catch {
    return civilDateKey(date);
  }
}

/** Libellés des 7 colonnes de la semaine, alignés sur le début de semaine. */
export function agendaWeekdayLabels(
  weekStart: AgendaWeekStart,
  locale: string,
  style: 'short' | 'narrow' | 'long' = 'short'
): string[] {
  // 4 janvier 2026 est un dimanche : référence stable pour les noms de jours.
  const sunday = { year: 2026, month: 1, day: 4 };
  return Array.from({ length: 7 }, (_, index) =>
    formatAgendaCivilDate(addCivilDays(sunday, (weekStart + index) % 7), locale, {
      weekday: style,
    })
  );
}

export function agendaMonthLabel(year: number, month: number, locale: string): string {
  return formatAgendaCivilDate({ year, month, day: 1 }, locale, {
    month: 'long',
    year: 'numeric',
  });
}

export const AGENDA_STATE_LABELS: Record<AgendaItemState, string> = {
  draft: 'Brouillon',
  scheduled: 'Programmé',
  published: 'Publié',
  idea: 'Idée',
  deadline: 'Échéance',
};

export const AGENDA_KIND_LABELS: Record<AgendaItemKind, string> = {
  article: 'Article',
  thought: 'Pensée',
  idea: 'Idée',
  deadline: 'Échéance',
};
