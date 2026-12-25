import { describe, expect, it } from 'vitest';

import {
  MOBILE_V2_RELEASE,
  filterWhatsNewReleases,
  formatWhatsNewDate,
  getMobileWhatsNewReleases,
  getReleaseKindLabel,
} from './whats-new-data';

describe('whats-new-data', () => {
  it('place la release Qoe Mobile v2 en tête et trie chronologiquement', () => {
    const releases = getMobileWhatsNewReleases();
    expect(releases[0]?.id).toBe(MOBILE_V2_RELEASE.id);
    for (let i = 1; i < releases.length; i += 1) {
      expect(releases[i - 1].date >= releases[i].date).toBe(true);
    }
  });

  it('filtre par catégorie', () => {
    const releases = getMobileWhatsNewReleases();
    const features = filterWhatsNewReleases(releases, 'feature');
    expect(features.length).toBeGreaterThan(0);
    expect(features.every((r) => r.kind === 'feature')).toBe(true);
    expect(filterWhatsNewReleases(releases, 'all')).toHaveLength(releases.length);
  });

  it('renvoie les libellés FR/EN et formate la date sans crash', () => {
    expect(getReleaseKindLabel('feature', 'fr')).toBe('Nouveauté');
    expect(getReleaseKindLabel('feature', 'en')).toBe('New');
    expect(formatWhatsNewDate('2026-12-25', 'fr')).toContain('2026');
    expect(formatWhatsNewDate('invalid-date', 'fr')).toBe('invalid-date');
  });
});
