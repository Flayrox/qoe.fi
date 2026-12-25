import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime } from '../dates';

describe('formatDateTime', () => {
  it('formate une date et une heure françaises courtes', () => {
    const out = formatDateTime('2026-08-17T12:32:00', undefined, 'fr-FR');
    expect(out).toContain('2026');
    expect(out).toContain('12:32');
  });

  it('accepte des options et une locale explicites', () => {
    const out = formatDateTime('2026-08-17T12:32:00Z', { day: 'numeric', month: 'long' }, 'en-GB');
    expect(out).toContain('August');
    expect(out).not.toContain('2026');
  });

  it('rend une chaîne vide pour une entrée absente ou invalide', () => {
    expect(formatDateTime(null)).toBe('');
    expect(formatDateTime(undefined)).toBe('');
    expect(formatDateTime('')).toBe('');
    expect(formatDateTime('pas-une-date')).toBe('');
  });

  it('formatDate reste la date courte localisée', () => {
    expect(formatDate('2026-08-17', undefined, 'fr-FR')).toContain('2026');
  });
});
