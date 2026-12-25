import { describe, expect, it } from 'vitest';

import {
  filterSettingsIndex,
  getSettingsSearchIndex,
  normalizeSearchText,
} from './settings-search';

describe('settings-search', () => {
  const index = getSettingsSearchIndex(undefined, { includeDev: false });

  it('normalise la casse, les accents et les espaces', () => {
    expect(normalizeSearchText('  État   du  Sérvice  ')).toBe('etat du service');
    expect(normalizeSearchText('Confidentialité & Données')).toBe('confidentialite & donnees');
  });

  it('retourne une liste vide quand la requête est vide', () => {
    expect(filterSettingsIndex(index, '')).toEqual([]);
    expect(filterSettingsIndex(index, '   ')).toEqual([]);
  });

  it.each([
    ['2FA', '/settings/security'],
    ['mot de passe', '/settings/account'],
    ['taille', '/settings/appearance'],
    ['police', '/settings/appearance'],
    ['sombre', '/settings/appearance'],
    ['mots masqués', '/settings/privacy'],
    ['mots masques', '/settings/privacy'],
    ['export', '/settings/data'],
    ['notifications', '/settings/notifications'],
    ['langue', '/settings/language'],
    ['abonnements', '/billing'],
    ['facturation', '/billing'],
    ['recours', '/settings/appeals'],
    ['support', '/support'],
    ['nouveautés', '/whats-new'],
    ['nouveautes', '/whats-new'],
    ['légaux', '/legal'],
    ['statut', '/service-status'],
  ])('trouve %s → %s', (query, expectedRoute) => {
    const results = filterSettingsIndex(index, query);
    expect(results.length).toBeGreaterThan(0);
    expect(results.some((entry) => entry.route === expectedRoute)).toBe(true);
  });

  it('classe les correspondances exactes sur le titre/mot-clé en premier', () => {
    const results = filterSettingsIndex(index, '2fa');
    expect(results[0]?.route).toBe('/settings/security');
  });

  it('exige que tous les mots de la requête correspondent (recherche multi-mots)', () => {
    const results = filterSettingsIndex(index, 'texte taille');
    expect(results[0]?.id).toBe('font-scale');
    expect(filterSettingsIndex(index, '2fa inexistantxyz')).toEqual([]);
  });

  it('n’inclut le labo UI que lorsque includeDev est vrai', () => {
    expect(index.some((e) => e.route === '/dev/ui-lab')).toBe(false);
    const devIndex = getSettingsSearchIndex(undefined, { includeDev: true });
    expect(devIndex.some((e) => e.route === '/dev/ui-lab')).toBe(true);
  });

  it('utilise le traducteur fourni pour les titres et sections', () => {
    const translated = getSettingsSearchIndex((key, fallback) =>
      key === 'settings.language' ? 'Language' : fallback
    );
    const results = filterSettingsIndex(translated, 'language');
    expect(results[0]?.title).toBe('Language');
  });
});
