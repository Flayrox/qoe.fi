import { describe, expect, it } from 'vitest';
import { getMobileNavEntries } from './mobile-nav';

describe('sidebar mobile unifiée dérivée du manifeste', () => {
  it('rend la liste épurée lecteur (zéro doublon Profil/Activité de la Tab Bar)', () => {
    const entries = getMobileNavEntries(false);
    expect(entries.map((entry) => entry.surface.defaultLabel)).toEqual([
      'Bibliothèque',
      'Historique',
      'Abonnements & Portefeuille',
      'Paramètres et confidentialité',
      'Aide, support & recours',
    ]);
    expect(entries.map((entry) => entry.group)).toEqual([
      'main',
      'main',
      'main',
      'bottom',
      'bottom',
    ]);
  });

  it('ajoute l’Espace créateur uniquement pour un créateur ou un admin', () => {
    expect(getMobileNavEntries(false).map((entry) => entry.surface.id)).not.toContain(
      'mobile.sidebar.creator'
    );
    const creatorEntries = getMobileNavEntries(true);
    expect(creatorEntries.map((entry) => entry.surface.id)).toContain('mobile.sidebar.creator');
    expect(creatorEntries[0]?.surface.defaultLabel).toBe('Espace créateur');
  });

  it('conserve les routes internes du manifeste (zéro lien externe cassé)', () => {
    const entries = getMobileNavEntries(true);
    const byId = new Map(entries.map((entry) => [entry.surface.id, entry.surface]));
    expect(byId.get('mobile.sidebar.creator')?.path).toBe('/studio');
    expect(byId.get('mobile.sidebar.library')?.path).toBe('/library');
    expect(byId.get('mobile.sidebar.history')?.path).toBe('/history');
    expect(byId.get('mobile.sidebar.billing')?.path).toBe('/billing');
    expect(byId.get('mobile.sidebar.support')?.path).toBe('/support');
    expect(byId.get('mobile.sidebar.support')?.external).toBe(false);
    expect(byId.has('mobile.sidebar.profile')).toBe(false);
    expect(byId.has('mobile.sidebar.notifications')).toBe(false);
  });
});
