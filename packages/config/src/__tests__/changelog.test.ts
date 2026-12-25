import { describe, expect, it } from 'vitest';
import {
  CHANGELOG_KIND_COPY,
  RELEASES,
  formatReleaseDate,
  getReleases,
  localizedChangelogText,
} from '../changelog';

describe('changelog — source de la page Quoi de neuf', () => {
  it('garde des identifiants uniques, des dates valides et du texte FR/EN complet', () => {
    const ids = new Set<string>();
    for (const release of RELEASES) {
      expect(ids.has(release.id), release.id).toBe(false);
      ids.add(release.id);
      expect(release.date, release.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isNaN(new Date(`${release.date}T00:00:00Z`).getTime())).toBe(false);
      expect(release.title.fr.trim().length).toBeGreaterThan(0);
      expect(release.title.en.trim().length).toBeGreaterThan(0);
      expect(release.summary.fr.trim().length).toBeGreaterThan(0);
      expect(release.summary.en.trim().length).toBeGreaterThan(0);
      expect(release.highlights.length).toBeGreaterThan(0);
      for (const highlight of release.highlights) {
        expect(highlight.fr.trim().length).toBeGreaterThan(0);
        expect(highlight.en.trim().length).toBeGreaterThan(0);
      }
      expect(CHANGELOG_KIND_COPY[release.kind].fr.length).toBeGreaterThan(0);
      expect(CHANGELOG_KIND_COPY[release.kind].en.length).toBeGreaterThan(0);
    }
  });

  it('trie les entrées de la plus récente à la plus ancienne sans muter la source', () => {
    const mixed = [...RELEASES].reverse();
    const sorted = getReleases(mixed);
    for (let i = 1; i < sorted.length; i += 1) {
      expect(sorted[i - 1].date >= sorted[i].date).toBe(true);
    }
    // La source n'est pas réordonnée par la copie.
    expect(mixed[0]).toBe([...RELEASES].reverse()[0]);
  });

  it('choisit la langue demandée et retombe sur le français', () => {
    const text = { fr: 'Bonjour', en: 'Hello' };
    expect(localizedChangelogText(text, 'fr')).toBe('Bonjour');
    expect(localizedChangelogText(text, 'en-GB')).toBe('Hello');
    expect(localizedChangelogText(text, undefined)).toBe('Bonjour');
  });

  it('formate une date de façon déterministe en FR et EN, et tolère une date invalide', () => {
    expect(formatReleaseDate('2026-12-24', 'fr')).toContain('2026');
    expect(formatReleaseDate('2026-12-24', 'fr')).toContain('décembre');
    expect(formatReleaseDate('2026-12-24', 'en')).toContain('December');
    expect(formatReleaseDate('pas-une-date', 'fr')).toBe('pas-une-date');
  });
});
