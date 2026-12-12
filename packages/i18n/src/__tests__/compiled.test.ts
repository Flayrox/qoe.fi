import { describe, expect, it } from 'vitest';
import { catalogMessages, compiledText } from '../compiled';

// La forme des messages compilés (tableaux Lingui) appartient au paquet i18n.
// Ce test est volontairement autonome : le garde-fou sur les vrais catalogues
// vit dans apps/admin (test catalog-messages), celui-ci couvre les formes.

describe('compiledText', () => {
  it('rend un pluriel compilé en ICU éditable', () => {
    expect(
      compiledText([
        [
          'count',
          'plural',
          {
            one: ['#', ' publication disponible'],
            other: ['#', ' publications disponibles'],
          },
        ],
      ])
    ).toBe('{count, plural, one {# publication disponible} other {# publications disponibles}}');
  });

  it('garde les placeholders simples et le texte', () => {
    expect(compiledText(['Bonjour ', ['name'], ' !'])).toBe('Bonjour {name} !');
    expect(compiledText('déjà une chaîne')).toBe('déjà une chaîne');
    expect(compiledText(null)).toBe('');
  });

  it('rend un select imbriqué', () => {
    expect(
      compiledText([
        [
          'gender',
          'select',
          {
            male: ['Il'],
            female: ['Elle'],
            other: ['Iel'],
          },
        ],
      ])
    ).toBe('{gender, select, male {Il} female {Elle} other {Iel}}');
  });
});

describe('catalogMessages', () => {
  it('convertit toutes les valeurs en chaînes éditables', () => {
    expect(
      catalogMessages({
        messages: {
          a: 'texte',
          b: [['count', 'plural', { one: ['#'], other: ['#', 's'] }]],
        },
      })
    ).toEqual({ a: 'texte', b: '{count, plural, one {#} other {#s}}' });
  });
});
