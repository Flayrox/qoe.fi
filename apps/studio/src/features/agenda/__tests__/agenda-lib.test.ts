import { describe, expect, it } from 'vitest';
import type { AgendaItem } from '@qoe/config';
import {
  canScheduleAgendaItem,
  formatAgendaWeekRange,
  groupAgendaItemsByDay,
  isEntryItem,
} from '../lib/agenda';
import {
  browserTimezone,
  formatAgendaInstant,
  initialEntryScheduleDraft,
  initialScheduleDraft,
  parseScheduleDraftToUtc,
  schedulePresetDrafts,
} from '../lib/schedule';

function makeItem(overrides: Partial<AgendaItem> = {}): AgendaItem {
  return {
    id: 'item_1',
    kind: 'article',
    state: 'draft',
    title: 'Article',
    date: '2026-12-24T23:30:00.000Z',
    createdAt: '2026-12-20T09:00:00.000Z',
    updatedAt: '2026-12-24T09:00:00.000Z',
    publisherId: 'pub_1',
    publisherName: 'Carnet',
    publisherType: 'PERSONAL',
    ...overrides,
  };
}

describe('agenda — regroupement par jour', () => {
  it('range les éléments selon le fuseau de l’agenda', () => {
    // 23:30 UTC le 24 = 00:30 le 25 à Paris, encore le 24 à Montréal.
    const item = makeItem();
    expect(Object.keys(groupAgendaItemsByDay([item], 'Europe/Paris'))).toEqual(['2026-12-25']);
    expect(Object.keys(groupAgendaItemsByDay([item], 'America/Montreal'))).toEqual(['2026-12-24']);
  });

  it('trie les éléments d’un même jour par heure', () => {
    const late = makeItem({ id: 'late', date: '2026-12-25T15:00:00.000Z' });
    const early = makeItem({ id: 'early', date: '2026-12-25T08:00:00.000Z' });
    const grouped = groupAgendaItemsByDay([late, early], 'Europe/Paris');
    expect(grouped['2026-12-25']?.map((item) => item.id)).toEqual(['early', 'late']);
  });

  it('formate une plage de semaine lisible', () => {
    const range = formatAgendaWeekRange(
      [
        { year: 2026, month: 12, day: 21 },
        { year: 2026, month: 12, day: 22 },
        { year: 2026, month: 12, day: 23 },
        { year: 2026, month: 12, day: 24 },
        { year: 2026, month: 12, day: 25 },
        { year: 2026, month: 12, day: 26 },
        { year: 2026, month: 12, day: 27 },
      ],
      'fr-FR'
    );
    expect(range).toMatch(/21/);
    expect(range).toMatch(/27/);
    expect(range).toMatch(/2026/);
  });

  it('autorise la programmation selon le type et l’état', () => {
    expect(canScheduleAgendaItem(makeItem({ kind: 'article', state: 'draft' }), true)).toBe(true);
    expect(canScheduleAgendaItem(makeItem({ kind: 'article', state: 'draft' }), false)).toBe(false);
    expect(canScheduleAgendaItem(makeItem({ kind: 'article', state: 'published' }), true)).toBe(
      false
    );
    expect(canScheduleAgendaItem(makeItem({ kind: 'thought', state: 'scheduled' }), false)).toBe(
      true
    );
    expect(canScheduleAgendaItem(makeItem({ kind: 'thought', state: 'published' }), true)).toBe(
      false
    );
    expect(canScheduleAgendaItem(makeItem({ kind: 'idea', state: 'idea' }), true)).toBe(false);
    expect(isEntryItem(makeItem({ kind: 'deadline', state: 'deadline' }))).toBe(true);
  });
});

describe('agenda — programmation locale vers UTC', () => {
  const now = new Date('2026-12-25T10:00:00.000Z');

  it('préremplit le brouillon depuis une date existante dans le fuseau', () => {
    expect(initialScheduleDraft('2026-12-31T08:30:00.000Z', 'Europe/Paris', now)).toEqual({
      dateKey: '2026-12-31',
      time: '09:30',
    });
    expect(initialScheduleDraft(null, 'Europe/Paris', now)).toEqual({
      dateKey: '2026-12-26',
      time: '09:00',
    });
  });

  it('propose demain, le prochain lundi et la semaine suivante à 9 h', () => {
    const presets = schedulePresetDrafts('Europe/Paris', now);
    expect(presets.map((preset) => preset.id)).toEqual(['tomorrow', 'monday', 'nextWeek']);
    expect(presets[0]?.draft).toEqual({ dateKey: '2026-12-26', time: '09:00' });
    // 25 décembre 2026 est un vendredi → prochain lundi = 28 décembre.
    expect(presets[1]?.draft).toEqual({ dateKey: '2026-12-28', time: '09:00' });
    expect(presets[2]?.draft).toEqual({ dateKey: '2027-01-01', time: '09:00' });
  });

  it('convertit l’heure locale en UTC (hiver et été)', () => {
    const winter = parseScheduleDraftToUtc(
      { dateKey: '2026-12-26', time: '09:30' },
      'Europe/Paris',
      now
    );
    expect(winter.ok).toBe(true);
    if (winter.ok) expect(winter.iso).toBe('2026-12-26T08:30:00.000Z');

    const summer = parseScheduleDraftToUtc(
      { dateKey: '2027-07-01', time: '09:30' },
      'Europe/Paris',
      now
    );
    expect(summer.ok).toBe(true);
    if (summer.ok) expect(summer.iso).toBe('2027-07-01T07:30:00.000Z');
  });

  it('refuse les brouillons incomplets, passés ou inexistants', () => {
    expect(parseScheduleDraftToUtc({ dateKey: '', time: '09:00' }, 'Europe/Paris', now)).toEqual({
      ok: false,
      reason: 'missing',
    });
    expect(
      parseScheduleDraftToUtc({ dateKey: '2026-12-26', time: '99:00' }, 'Europe/Paris', now)
    ).toEqual({ ok: false, reason: 'invalid' });
    expect(
      parseScheduleDraftToUtc({ dateKey: '2026-12-25', time: '09:00' }, 'Europe/Paris', now)
    ).toEqual({ ok: false, reason: 'past' });
    // 29 mars 2026 à 02:30 n'existe pas à Paris (passage à l'heure d'été).
    expect(
      parseScheduleDraftToUtc({ dateKey: '2026-03-29', time: '02:30' }, 'Europe/Paris', now)
    ).toEqual({ ok: false, reason: 'nonexistent' });
  });

  it('formate un instant dans le fuseau demandé', () => {
    const formatted = formatAgendaInstant('2026-12-25T08:30:00.000Z', 'Europe/Paris', 'fr-FR');
    expect(formatted).toContain('25');
    expect(formatted).toContain('09:30');
    expect(formatAgendaInstant(null, 'Europe/Paris', 'fr-FR')).toBeNull();
  });

  it('préremplit une entrée avec le jour sélectionné ou sa date existante', () => {
    expect(
      initialEntryScheduleDraft('2026-12-30T17:00:00.000Z', 'Europe/Paris', '2026-12-25', now)
    ).toEqual({ dateKey: '2026-12-30', time: '18:00' });
    expect(initialEntryScheduleDraft(null, 'Europe/Paris', '2026-12-25', now)).toEqual({
      dateKey: '2026-12-25',
      time: '09:00',
    });
    expect(initialEntryScheduleDraft(null, 'Europe/Paris', undefined, now)).toEqual({
      dateKey: '2026-12-26',
      time: '09:00',
    });
  });

  it('retombe sur un fuseau valide pour le navigateur', () => {
    expect(browserTimezone()).toMatch(/\w/);
  });
});
