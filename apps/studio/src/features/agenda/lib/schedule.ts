import {
  addCivilDays,
  agendaTimeValue,
  civilDateKey,
  civilWeekday,
  isValidAgendaTimezone,
  parseCivilDateKey,
  toCivilDate,
  zonedDateTimeToUtc,
  type CivilDate,
} from '@qoe/config';

/** Fuseau du navigateur quand aucun fuseau d'agenda n'est fourni. */
export function browserTimezone(fallback = 'Europe/Paris'): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz && isValidAgendaTimezone(tz) ? tz : fallback;
  } catch {
    return fallback;
  }
}

export interface ScheduleDraft {
  dateKey: string;
  time: string;
}

export type SchedulePresetId = 'tomorrow' | 'monday' | 'nextWeek';

export type ParseScheduleResult =
  | { ok: true; date: Date; iso: string }
  | { ok: false; reason: 'missing' | 'invalid' | 'nonexistent' | 'past' };

export function todayCivil(timezone: string, now: Date = new Date()): CivilDate {
  return toCivilDate(now, timezone) ?? { year: 1970, month: 1, day: 1 };
}

/** Brouillon initial : date programmée existante, sinon demain 9 h locales. */
export function initialScheduleDraft(
  currentScheduledAt: string | null | undefined,
  timezone: string,
  now: Date = new Date()
): ScheduleDraft {
  if (currentScheduledAt) {
    const civil = toCivilDate(currentScheduledAt, timezone);
    const time = agendaTimeValue(currentScheduledAt, timezone);
    if (civil && time) {
      return { dateKey: civilDateKey(civil), time };
    }
  }
  const today = todayCivil(timezone, now);
  return { dateKey: civilDateKey(addCivilDays(today, 1)), time: '09:00' };
}

/** Raccourcis proposés dans le dialogue de programmation (heure locale de l'agenda). */
export function schedulePresetDrafts(
  timezone: string,
  now: Date = new Date()
): { id: SchedulePresetId; draft: ScheduleDraft }[] {
  const today = todayCivil(timezone, now);
  const tomorrow = addCivilDays(today, 1);
  const weekday = civilWeekday(today);
  // Prochain lundi strictement futur (0 = dimanche … 6 = samedi, lundi = 1).
  const daysUntilMonday = (1 - weekday + 7) % 7 || 7;
  const monday = addCivilDays(today, daysUntilMonday);
  const nextWeek = addCivilDays(today, 7);
  return [
    { id: 'tomorrow', draft: { dateKey: civilDateKey(tomorrow), time: '09:00' } },
    { id: 'monday', draft: { dateKey: civilDateKey(monday), time: '09:00' } },
    { id: 'nextWeek', draft: { dateKey: civilDateKey(nextWeek), time: '09:00' } },
  ];
}

/**
 * Convertit date + heure locales (dans le fuseau de l'agenda) en instant UTC.
 * Refuse une date passée, incomplète ou inexistante (passage à l'heure d'été).
 */
export function parseScheduleDraftToUtc(
  draft: ScheduleDraft,
  timezone: string,
  now: Date = new Date()
): ParseScheduleResult {
  if (!draft.dateKey || !draft.time) {
    return { ok: false, reason: 'missing' };
  }
  if (!parseCivilDateKey(draft.dateKey)) {
    return { ok: false, reason: 'invalid' };
  }
  const match = /^(\d{2}):(\d{2})$/.exec(draft.time.trim());
  if (!match) {
    return { ok: false, reason: 'invalid' };
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) {
    return { ok: false, reason: 'invalid' };
  }
  const utc = zonedDateTimeToUtc(draft.dateKey, `${match[1]}:${match[2]}`, timezone);
  if (!utc) {
    return { ok: false, reason: 'nonexistent' };
  }
  if (utc.getTime() <= now.getTime()) {
    return { ok: false, reason: 'past' };
  }
  return { ok: true, date: utc, iso: utc.toISOString() };
}

/** Date lisible dans le fuseau de l'agenda (ex. « ven. 25 déc. 2026, 09:30 »). */
export function formatAgendaInstant(
  value: string | null | undefined,
  timezone: string,
  locale: string,
  options: Intl.DateTimeFormatOptions = {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }
): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(locale, { ...options, timeZone: timezone }).format(date);
  } catch {
    try {
      return new Intl.DateTimeFormat(locale, options).format(date);
    } catch {
      return null;
    }
  }
}

/** Brouillon date/heure d'une entrée (idée ou échéance) existante ou nouvelle. */
export function initialEntryScheduleDraft(
  dueAt: string | null | undefined,
  timezone: string,
  defaultDateKey?: string,
  now: Date = new Date()
): ScheduleDraft {
  if (dueAt) {
    const civil = toCivilDate(dueAt, timezone);
    const time = agendaTimeValue(dueAt, timezone);
    if (civil && time) {
      return { dateKey: civilDateKey(civil), time };
    }
  }
  if (defaultDateKey && parseCivilDateKey(defaultDateKey)) {
    return { dateKey: defaultDateKey, time: '09:00' };
  }
  const today = todayCivil(timezone, now);
  return { dateKey: civilDateKey(addCivilDays(today, 1)), time: '09:00' };
}
