import { describe, it, expect } from 'vitest';
import { filterFaq, defaultFaq } from './help-faq';

// Textes de support e-mail validés : six pages lecteur, règles créateur,
// quatre modèles support, FAQ RGPD. Vérifie leur présence et leur complétude.

const EXPECTED_IDS = [
  'mail-no-receipt',
  'mail-unsolicited',
  'mail-unsubscribe',
  'mail-confirm',
  'mail-why-qoefi',
  'mail-gdpr',
  'mail-who-sees',
  'creator-email-rules',
  'support-tpl-unsolicited',
  'support-tpl-unsubscribe',
  'support-tpl-export',
  'support-tpl-impostor',
];

describe('FAQ e-mail', () => {
  const all = defaultFaq();

  it('contient tous les textes validés avec des champs FR/EN non vides', () => {
    for (const id of EXPECTED_IDS) {
      const entry = all.find((e) => e.id === id);
      expect(entry, `entrée manquante : ${id}`).toBeDefined();
      expect(entry!.qFr.trim().length).toBeGreaterThan(0);
      expect(entry!.aFr.trim().length).toBeGreaterThan(0);
      expect(entry!.qEn.trim().length).toBeGreaterThan(0);
      expect(entry!.aEn.trim().length).toBeGreaterThan(0);
    }
  });

  it('les identifiants sont uniques', () => {
    const ids = all.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('la recherche « désinscri » trouve la page de désinscription', () => {
    const res = filterFaq(all, 'désinscri');
    expect(res.some((e) => e.id === 'mail-unsubscribe')).toBe(true);
  });

  it('la recherche anglaise « unsubscribe » trouve aussi la page de désinscription', () => {
    const res = filterFaq(all, 'unsubscribe');
    expect(res.some((e) => e.id === 'mail-unsubscribe')).toBe(true);
  });
});
