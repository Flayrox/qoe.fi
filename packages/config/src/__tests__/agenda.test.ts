import { describe, expect, it } from 'vitest';
import {
  AGENDA_DEFAULT_TIMEZONE,
  agendaDateKey,
  agendaWeekdayLabels,
  agendaTimeValue,
  addAgendaMonths,
  buildAgendaMonthGrid,
  buildAgendaWeek,
  civilDateKey,
  civilWeekday,
  formatAgendaCivilDate,
  isValidAgendaTimezone,
  listAgendaTimezones,
  normalizeAgendaPreferences,
  parseCivilDateKey,
  startOfAgendaWeek,
  toCivilDate,
  zonedDateTimeToUtc,
} from '../agenda';

describe('agenda — préférences', () => {
  it('normalise des préférences absentes ou invalides', () => {
    expect(normalizeAgendaPreferences(null)).toEqual({
      timezone: AGENDA_DEFAULT_TIMEZONE,
      weekStart: 1,
      defaultView: 'month',
    });
    expect(
      normalizeAgendaPreferences({
        timezone: 'Mars/Olympus',
        weekStart: 3 as never,
        defaultView: 'year' as never,
      })
    ).toEqual({ timezone: AGENDA_DEFAULT_TIMEZONE, weekStart: 1, defaultView: 'month' });
  });

  it('conserve des préférences valides', () => {
    expect(
      normalizeAgendaPreferences({
        publisherId: 'pub-1',
        timezone: 'America/Montreal',
        weekStart: 0,
        defaultView: 'week',
      })
    ).toEqual({
      publisherId: 'pub-1',
      timezone: 'America/Montreal',
      weekStart: 0,
      defaultView: 'week',
    });
  });

  it('valide les fuseaux horaires', () => {
    expect(isValidAgendaTimezone('Europe/Paris')).toBe(true);
    expect(isValidAgendaTimezone('UTC')).toBe(true);
    expect(isValidAgendaTimezone('Pas/Un-Fuseau')).toBe(false);
    expect(isValidAgendaTimezone('')).toBe(false);
    expect(listAgendaTimezones().length).toBeGreaterThan(10);
  });
});

describe('agenda — dates civiles et grilles', () => {
  it('convertit un instant en date civile dans le fuseau', () => {
    // 23:30 UTC le 24 décembre = 00:30 le 25 décembre à Paris.
    const instant = '2026-12-24T23:30:00.000Z';
    expect(toCivilDate(instant, 'Europe/Paris')).toEqual({ year: 2026, month: 12, day: 25 });
    expect(toCivilDate(instant, 'America/Montreal')).toEqual({ year: 2026, month: 12, day: 24 });
    expect(agendaDateKey(instant, 'Europe/Paris')).toBe('2026-12-25');
    expect(agendaDateKey('pas une date')).toBeNull();
  });

  it('parse les clés de date civiles', () => {
    expect(parseCivilDateKey('2026-02-28')).toEqual({ year: 2026, month: 2, day: 28 });
    expect(parseCivilDateKey('2026-02-30')).toBeNull();
    expect(parseCivilDateKey('2026-2-3')).toBeNull();
  });

  it('calcule le début de semaine selon le jour choisi', () => {
    const friday = { year: 2026, month: 12, day: 25 };
    expect(civilWeekday(friday)).toBe(5);
    expect(civilDateKey(startOfAgendaWeek(friday, 1))).toBe('2026-12-21');
    expect(civilDateKey(startOfAgendaWeek(friday, 0))).toBe('2026-12-20');
    expect(civilDateKey(startOfAgendaWeek(friday, 6))).toBe('2026-12-19');
  });

  it('construit une semaine de 7 jours ordonnée', () => {
    const week = buildAgendaWeek({ year: 2026, month: 12, day: 25 }, 1).map(civilDateKey);
    expect(week).toEqual([
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
      '2026-12-27',
    ]);
  });

  it('construit une grille de mois de 42 jours', () => {
    const grid = buildAgendaMonthGrid(2026, 12, 1).map(civilDateKey);
    expect(grid).toHaveLength(42);
    expect(grid[0]).toBe('2026-11-30');
    expect(grid[41]).toBe('2027-01-10');
    expect(grid).toContain('2026-12-25');
  });

  it('navigue entre les mois en passant les bornes d’année', () => {
    expect(addAgendaMonths(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(addAgendaMonths(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
  });

  it('formate les libellés de jours alignés sur le début de semaine', () => {
    const mondayFirst = agendaWeekdayLabels(1, 'fr-FR', 'narrow');
    expect(mondayFirst).toHaveLength(7);
    const sundayFirst = agendaWeekdayLabels(0, 'fr-FR', 'narrow');
    expect(sundayFirst[0]).toBe(mondayFirst[6]);
    expect(
      formatAgendaCivilDate({ year: 2026, month: 12, day: 25 }, 'fr-FR', { weekday: 'long' })
    ).toBe('vendredi');
  });
});

describe('agenda — fuseaux horaires et conversion UTC', () => {
  it('convertit une heure locale en UTC selon le fuseau', () => {
    // Hiver : Paris = UTC+1.
    expect(zonedDateTimeToUtc('2026-12-25', '09:30', 'Europe/Paris')?.toISOString()).toBe(
      '2026-12-25T08:30:00.000Z'
    );
    // Été : Paris = UTC+2.
    expect(zonedDateTimeToUtc('2026-07-01', '09:30', 'Europe/Paris')?.toISOString()).toBe(
      '2026-07-01T07:30:00.000Z'
    );
    // New York : UTC-5 en hiver.
    expect(zonedDateTimeToUtc('2026-01-15', '12:00', 'America/New_York')?.toISOString()).toBe(
      '2026-01-15T17:00:00.000Z'
    );
  });

  it('lit l’heure locale d’un instant', () => {
    expect(agendaTimeValue('2026-12-25T08:30:00.000Z', 'Europe/Paris')).toBe('09:30');
    expect(agendaTimeValue('2026-12-25T08:30:00.000Z', 'America/Montreal')).toBe('03:30');
  });

  it('retourne null pour une date ou une heure invalide', () => {
    expect(zonedDateTimeToUtc('2026-12-25', '25:00', 'Europe/Paris')).toBeNull();
    expect(zonedDateTimeToUtc('invalide', '10:00', 'Europe/Paris')).toBeNull();
    expect(zonedDateTimeToUtc('2026-12-25', '10:00', 'Pas/Un-Fuseau')).toBeNull();
  });
});
