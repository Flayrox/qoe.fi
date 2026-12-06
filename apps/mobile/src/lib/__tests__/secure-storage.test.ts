import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  secureMap: new Map<string, string>(),
  legacyMap: new Map<string, string>(),
  secureOptions: [] as unknown[],
  secureAvailable: true,
  platformOS: 'ios' as 'ios' | 'android' | 'web',
}));

vi.mock('expo-secure-store', () => ({
  isAvailableAsync: vi.fn(async () => mocks.secureAvailable),
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 4,
  getItemAsync: vi.fn(async (key: string) => mocks.secureMap.get(key) ?? null),
  setItemAsync: vi.fn(async (key: string, value: string, options?: unknown) => {
    mocks.secureOptions.push(options);
    mocks.secureMap.set(key, value);
  }),
  deleteItemAsync: vi.fn(async (key: string) => {
    mocks.secureMap.delete(key);
  }),
}));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async (key: string) => mocks.legacyMap.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      mocks.legacyMap.set(key, value);
    }),
    removeItem: vi.fn(async (key: string) => {
      mocks.legacyMap.delete(key);
    }),
  },
}));

vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return mocks.platformOS;
    },
  },
}));

async function loadStorage() {
  vi.resetModules();
  return (await import('../secure-storage')).secureStorage;
}

describe('secure-storage mobile', () => {
  beforeEach(() => {
    mocks.secureMap.clear();
    mocks.legacyMap.clear();
    mocks.secureOptions.length = 0;
    mocks.secureAvailable = true;
    mocks.platformOS = 'ios';
    vi.clearAllMocks();
  });

  it('découpe les grosses sessions dans SecureStore et les relit intactes', async () => {
    const storage = await loadStorage();
    const session = JSON.stringify({
      access_token: 'a'.repeat(4200),
      refresh_token: 'r'.repeat(100),
    });

    await storage.setItem('sb-qoe-auth-token', session);

    expect(await storage.getItem('sb-qoe-auth-token')).toBe(session);
    const chunks = [...mocks.secureMap.keys()].filter((key) =>
      key.startsWith('sb-qoe-auth-token.')
    );
    expect(chunks.length).toBeGreaterThan(1);
    const meta = mocks.secureMap.get('sb-qoe-auth-token');
    expect(meta?.startsWith('qoe.secure.v1:')).toBe(true);
    expect(mocks.legacyMap.size).toBe(0);
    expect(
      mocks.secureOptions.every(
        (options) => (options as { keychainAccessible?: number }).keychainAccessible === 4
      )
    ).toBe(true);
  });

  it('migre un jeton AsyncStorage vers SecureStore puis efface l’ancien', async () => {
    const storage = await loadStorage();
    mocks.legacyMap.set('sb-qoe-auth-token', 'legacy-session');

    expect(await storage.getItem('sb-qoe-auth-token')).toBe('legacy-session');
    expect(await storage.getItem('sb-qoe-auth-token')).toBe('legacy-session');
    expect(mocks.legacyMap.has('sb-qoe-auth-token')).toBe(false);
    expect(mocks.secureMap.has('sb-qoe-auth-token')).toBe(true);
  });

  it('supprime le pointeur et tous les morceaux', async () => {
    const storage = await loadStorage();
    await storage.setItem('qoe_saved_accounts_v1', 'x'.repeat(4000));
    await storage.removeItem('qoe_saved_accounts_v1');

    expect(mocks.secureMap.size).toBe(0);
    expect(await storage.getItem('qoe_saved_accounts_v1')).toBeNull();
  });

  it('sans SecureStore, garde la session en mémoire et retire l’ancien clair', async () => {
    mocks.secureAvailable = false;
    mocks.legacyMap.set('sb-qoe-auth-token', 'plaintext-legacy');
    const storage = await loadStorage();

    expect(await storage.getItem('sb-qoe-auth-token')).toBeNull();
    expect(mocks.legacyMap.has('sb-qoe-auth-token')).toBe(false);

    await storage.setItem('sb-qoe-auth-token', 'memory-only');
    expect(await storage.getItem('sb-qoe-auth-token')).toBe('memory-only');
    expect(mocks.legacyMap.size).toBe(0);
    expect(mocks.secureMap.size).toBe(0);
  });

  it('sur web utilise sessionStorage et jamais localStorage', async () => {
    const session = new Map<string, string>();
    const localStorage = new Map<string, string>();
    mocks.platformOS = 'web';
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        sessionStorage: {
          getItem: (key: string) => session.get(key) ?? null,
          setItem: (key: string, value: string) => session.set(key, value),
          removeItem: (key: string) => session.delete(key),
        },
        localStorage: {
          getItem: (key: string) => localStorage.get(key) ?? null,
          setItem: (key: string, value: string) => localStorage.set(key, value),
        },
      },
    });

    try {
      const storage = await loadStorage();
      await storage.setItem('sb-qoe-auth-token', 'web-session');
      expect(await storage.getItem('sb-qoe-auth-token')).toBe('web-session');
      expect(session.get('sb-qoe-auth-token')).toBe('web-session');
      expect(localStorage.size).toBe(0);
      expect(mocks.secureMap.size).toBe(0);
    } finally {
      delete (globalThis as { window?: unknown }).window;
    }
  });
});
