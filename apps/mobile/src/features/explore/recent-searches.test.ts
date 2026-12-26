import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  addRecentAccount,
  addRecentSearch,
  clearRecentSearches,
  deleteRecentSearch,
  loadRecentAccounts,
  loadRecentSearches,
  MAX_RECENT_ACCOUNTS,
  MAX_RECENT_SEARCHES,
  normalizeSearchQuery,
  RECENT_ACCOUNTS_STORAGE_KEY,
  RECENT_SEARCHES_STORAGE_KEY,
  recordRecentAccount,
  recordRecentSearch,
  removeRecentSearch,
  sanitizeRecentAccounts,
  sanitizeRecentSearches,
  wipeRecentAccounts,
  wipeRecentSearches,
  type RecentAccount,
} from './recent-searches';

const mockState = vi.hoisted(() => ({
  storage: new Map<string, string>(),
  failNextRead: false,
  failNextWrite: false,
}));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async (key: string) => {
      if (mockState.failNextRead) {
        mockState.failNextRead = false;
        throw new Error('storage read error');
      }
      return mockState.storage.get(key) ?? null;
    }),
    setItem: vi.fn(async (key: string, value: string) => {
      if (mockState.failNextWrite) {
        mockState.failNextWrite = false;
        throw new Error('storage write error');
      }
      mockState.storage.set(key, value);
    }),
    removeItem: vi.fn(async (key: string) => {
      mockState.storage.delete(key);
    }),
  },
}));

describe('recent-searches — fonctions pures', () => {
  it('normalise les espaces et ignore les chaînes vides', () => {
    expect(normalizeSearchQuery('   climat   2026  ')).toBe('climat 2026');
    expect(addRecentSearch(['ia'], '   ')).toEqual(['ia']);
  });

  it('ajoute en tête et déduplique sans tenir compte de la casse', () => {
    const initial = ['Design', 'Qoe', 'Économie'];
    expect(addRecentSearch(initial, '  qoe  ')).toEqual(['qoe', 'Design', 'Économie']);
  });

  it('borne strictement l’historique à 10 entrées', () => {
    let list: string[] = [];
    for (let i = 1; i <= 14; i += 1) {
      list = addRecentSearch(list, `requête ${i}`);
    }
    expect(MAX_RECENT_SEARCHES).toBe(10);
    expect(list).toHaveLength(10);
    expect(list[0]).toBe('requête 14');
    expect(list[9]).toBe('requête 5');
  });

  it('supprime une entrée individuelle et peut tout effacer', () => {
    const initial = ['Alpha', 'Beta', 'Gamma'];
    expect(removeRecentSearch(initial, 'beta')).toEqual(['Alpha', 'Gamma']);
    expect(removeRecentSearch(initial, 'inexistant')).toEqual(initial);
    expect(clearRecentSearches()).toEqual([]);
  });

  it('nettoie une charge corrompue ou hétérogène', () => {
    expect(sanitizeRecentSearches('pas un tableau')).toEqual([]);
    expect(sanitizeRecentSearches(['  un  ', '', 42, null, 'UN', 'deux', 'trois'], 2)).toEqual([
      'un',
      'deux',
    ]);
  });
});

describe('recent-searches — persistance AsyncStorage', () => {
  beforeEach(() => {
    mockState.storage.clear();
    mockState.failNextRead = false;
    mockState.failNextWrite = false;
  });

  it('persiste, déduplique, supprime et efface dans AsyncStorage', async () => {
    expect(await loadRecentSearches()).toEqual([]);

    await recordRecentSearch('Climat');
    await recordRecentSearch('Tech');
    await recordRecentSearch('climat');

    expect(await loadRecentSearches()).toEqual(['climat', 'Tech']);

    const afterDelete = await deleteRecentSearch('Tech');
    expect(afterDelete).toEqual(['climat']);
    expect(await loadRecentSearches()).toEqual(['climat']);

    await wipeRecentSearches();
    expect(mockState.storage.has(RECENT_SEARCHES_STORAGE_KEY)).toBe(false);
    expect(await loadRecentSearches()).toEqual([]);
  });

  it('tolère un JSON corrompu ou une erreur disque', async () => {
    mockState.storage.set(RECENT_SEARCHES_STORAGE_KEY, '{invalide');
    expect(await loadRecentSearches()).toEqual([]);

    mockState.failNextRead = true;
    expect(await loadRecentSearches()).toEqual([]);

    mockState.failNextWrite = true;
    await expect(recordRecentSearch('IA')).resolves.toEqual(['IA']);
  });
});

describe('recent-accounts — rail d’avatars Explorer', () => {
  beforeEach(() => {
    mockState.storage.clear();
    mockState.failNextRead = false;
    mockState.failNextWrite = false;
  });

  it('ajoute, déduplique sans `@` et borne à MAX_RECENT_ACCOUNTS', () => {
    let list: RecentAccount[] = [];
    for (let i = 1; i <= 10; i += 1) {
      list = addRecentAccount(list, { username: `user${i}`, name: `User ${i}` });
    }
    expect(MAX_RECENT_ACCOUNTS).toBe(8);
    expect(list).toHaveLength(8);
    expect(list[0].username).toBe('user10');

    const deduped = addRecentAccount(list, {
      username: '@USER10',
      name: 'User Ten',
      logoUrl: 'https://cdn.example/10.png',
    });
    expect(deduped).toHaveLength(8);
    expect(deduped[0]).toEqual({
      username: 'USER10',
      name: 'User Ten',
      logoUrl: 'https://cdn.example/10.png',
      type: null,
    });
  });

  it('sanitise et persiste les comptes récents', async () => {
    expect(sanitizeRecentAccounts([{ username: '' }, null, { username: '@camille' }])).toEqual([
      { username: 'camille', name: 'camille', logoUrl: null, type: null },
    ]);

    await recordRecentAccount({ username: 'camille', name: 'Camille', type: 'PERSONAL' });
    await recordRecentAccount({ username: 'journal', name: 'Le Journal', type: 'MEDIA' });

    expect((await loadRecentAccounts()).map((a) => a.username)).toEqual(['journal', 'camille']);

    await wipeRecentAccounts();
    expect(mockState.storage.has(RECENT_ACCOUNTS_STORAGE_KEY)).toBe(false);
    expect(await loadRecentAccounts()).toEqual([]);
  });
});
