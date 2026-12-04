// =====================================================================
// 🧪 formatDate — une date, la langue de la page
// =====================================================================
// Le produit formatait ses dates en `fr-FR` en dur : le jour où l'EN est
// activé, tout le reste bascule sauf les dates. Ce test fixe la règle :
// la locale active décide, le français reste le repli, une date cassée ne
// s'affiche pas « Invalid Date ».
// =====================================================================

import { afterEach, describe, expect, it } from 'vitest';
import { i18n } from '@lingui/core';
import { formatDate, niceDateShort } from '../dates';

const DATE = new Date(2026, 7, 17, 14, 32);

afterEach(() => {
  i18n.load('fr', {});
  i18n.activate('fr');
});

describe('formatDate', () => {
  it('suit la locale active', () => {
    i18n.load('fr', {});
    i18n.activate('fr');
    expect(formatDate(DATE)).toBe('17 août 2026');

    i18n.load('en', {});
    i18n.activate('en');
    expect(formatDate(DATE)).toBe('Aug 17, 2026');
  });

  it('les dates longues et courtes suivent la même règle', () => {
    i18n.load('en', {});
    i18n.activate('en');
    expect(niceDateShort(DATE)).toBe('Aug 17, 2026');
  });

  it('accepte une locale explicite, prioritaire sur la locale active', () => {
    expect(formatDate(DATE, undefined, 'en')).toBe('Aug 17, 2026');
    expect(formatDate(DATE, undefined, 'fr')).toBe('17 août 2026');
  });

  it('garde les options demandées', () => {
    expect(formatDate(DATE, { day: '2-digit', month: '2-digit' }, 'fr')).toBe('17/08');
  });

  it('ne rend jamais « Invalid Date »', () => {
    expect(formatDate(new Date('pas une date'))).toBe('');
    // Une chaîne illisible est rendue telle quelle : la surface peut la
    // traiter, mais aucune exception pendant le rendu.
    expect(formatDate('pas une date')).toBe('pas une date');
  });

  it('retombe en français sur une locale invalide', () => {
    expect(formatDate(DATE, undefined, 'not a locale!')).toBe('17 août 2026');
  });
});
