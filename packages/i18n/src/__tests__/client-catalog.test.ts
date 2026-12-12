import { setupI18n } from '@lingui/core';
import { describe, expect, it } from 'vitest';
import { activateClientI18n } from '../provider';

// Le provider client reçoit le catalogue serveur + surcharges (`staticData`).
// Les surcharges sont des chaînes ICU non compilées : sans le compilateur
// runtime, Lingui les rendrait littéralement (accolades incluses).
// `i18n._` est exactement le chemin d'une macro `t`/`plural` compilée.

describe('activateClientI18n — surcharges côté client', () => {
  it('applique une surcharge plurielle à un t client', () => {
    const i18n = setupI18n();
    activateClientI18n(i18n, 'fr', {
      MkDoWf: '{count, plural, one {# surcharge client} other {# surcharges client}}',
    });

    expect(i18n._({ id: 'MkDoWf', message: 'défaut', values: { count: 2 } })).toBe(
      '2 surcharges client'
    );
    expect(i18n._({ id: 'MkDoWf', message: 'défaut', values: { count: 1 } })).toBe(
      '1 surcharge client'
    );
  });

  it('applique une surcharge de clé legacy (`t(clé)`)', () => {
    const i18n = setupI18n();
    activateClientI18n(i18n, 'fr', { 'common.save': 'Enregistrer (surchargé)' });

    expect(i18n._('common.save')).toBe('Enregistrer (surchargé)');
  });

  it('garde le catalogue compilé quand staticData est absent ou vide', () => {
    const withoutData = setupI18n();
    activateClientI18n(withoutData, 'fr');
    expect(withoutData._({ id: 'MkDoWf', message: 'défaut', values: { count: 2 } })).toBe(
      '2 publications disponibles'
    );

    const emptyData = setupI18n();
    activateClientI18n(emptyData, 'fr', {});
    expect(emptyData._({ id: 'MkDoWf', message: 'défaut', values: { count: 2 } })).toBe(
      '2 publications disponibles'
    );
  });

  it('retire une surcharge absente du staticData suivant', () => {
    const i18n = setupI18n();
    activateClientI18n(i18n, 'fr', {
      MkDoWf: '{count, plural, one {# X} other {# Y}}',
    });
    expect(i18n._({ id: 'MkDoWf', message: 'défaut', values: { count: 2 } })).toBe('2 Y');

    activateClientI18n(i18n, 'fr');
    expect(i18n._({ id: 'MkDoWf', message: 'défaut', values: { count: 2 } })).toBe(
      '2 publications disponibles'
    );
  });
});
