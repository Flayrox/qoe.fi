import { describe, expect, it } from 'vitest';
import frCatalog from '../../../../../../../../messages/fr.js';
import enCatalog from '../../../../../../../../messages/en.js';
import { catalogMessages, compiledText } from '@qoe/i18n/compiled';

// Garde-fou du CMS : tout message compilé doit sortir en texte non vide, sans
// `[object Object]`, et les pluriés doivent rester de l'ICU valide (une
// surcharge enregistrée depuis le défaut ne perd pas le pluriel).

describe('catalogMessages', () => {
  const catalogs: Array<[string, Record<string, string>]> = [
    ['fr', catalogMessages(frCatalog)],
    ['en', catalogMessages(enCatalog)],
  ];

  for (const [locale, messages] of catalogs) {
    it(`${locale} : aucun message vide ni [object Object]`, () => {
      const keys = Object.keys(messages);
      expect(keys.length).toBeGreaterThan(1000);
      const broken = Object.entries(messages).filter(
        ([, text]) => text.trim() === '' || text.includes('[object Object]')
      );
      expect(broken).toEqual([]);
    });
  }

  it('rend les branches plurielles en ICU éditable', () => {
    expect(compiledText(frCatalog.messages.MkDoWf)).toBe(
      '{count, plural, one {# publication disponible} other {# publications disponibles}}'
    );
    expect(compiledText(frCatalog.messages['2pLjfi'])).toBe(
      '{0, plural, one {# vote} other {# votes}}'
    );
  });

  it('garde les placeholders simples', () => {
    expect(compiledText(['Bonjour ', ['name']])).toBe('Bonjour {name}');
  });
});
