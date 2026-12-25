import { describe, expect, it } from 'vitest';
import {
  WELCOME_INTERESTS,
  WELCOME_MAX_INTERESTS,
  WELCOME_STORAGE_KEY,
  WELCOME_VERSION,
  normalizeWelcomeState,
  parseWelcomeState,
  serializeWelcomeState,
  toggleWelcomeInterest,
  welcomeInterestLabel,
} from '../welcome';

describe('@qoe/config/welcome — visite guidée publique', () => {
  it('expose des sujets uniques et lisibles dans les deux langues', () => {
    const ids = WELCOME_INTERESTS.map((interest) => interest.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('tech');
    expect(ids).toContain('science');
    for (const interest of WELCOME_INTERESTS) {
      expect(interest.label.fr.length).toBeGreaterThan(2);
      expect(interest.label.en.length).toBeGreaterThan(2);
    }
    expect(welcomeInterestLabel('tech', 'en')).toBe('Tech & AI');
    expect(welcomeInterestLabel('inconnu', 'fr')).toBe('inconnu');
  });

  it('ajoute, retire et plafonne les centres d’intérêt', () => {
    expect(toggleWelcomeInterest([], 'tech')).toEqual(['tech']);
    expect(toggleWelcomeInterest(['tech'], 'tech')).toEqual([]);
    expect(toggleWelcomeInterest(['tech'], 'inconnu')).toEqual(['tech']);

    const full = WELCOME_INTERESTS.slice(0, WELCOME_MAX_INTERESTS).map((item) => item.id);
    expect(toggleWelcomeInterest(full, 'mind')).toEqual(full);
    expect(toggleWelcomeInterest(full, 'tech')).not.toContain('tech');
  });

  it('relit un état valide et ignore les valeurs corrompues ou inconnues', () => {
    const raw = serializeWelcomeState({
      version: WELCOME_VERSION,
      status: 'done',
      theme: 'dark',
      interests: ['tech', 'inconnu', 'tech', 'culture'],
    });
    expect(parseWelcomeState(raw)).toEqual({
      version: WELCOME_VERSION,
      status: 'done',
      theme: 'dark',
      interests: ['tech', 'culture'],
    });

    expect(parseWelcomeState(null)).toBeNull();
    expect(parseWelcomeState('{')).toBeNull();
    expect(parseWelcomeState(JSON.stringify({ version: 99, status: 'done' }))).toBeNull();
    expect(parseWelcomeState(JSON.stringify({ version: 1, status: 'autre' }))).toBeNull();
    expect(
      normalizeWelcomeState({ version: 1, status: 'dismissed', theme: 'blue', interests: [] })
    ).toEqual({ version: 1, status: 'dismissed', interests: [] });
  });

  it('garde une clé de stockage stable', () => {
    expect(WELCOME_STORAGE_KEY).toBe('qoe_welcome_v1');
  });
});
