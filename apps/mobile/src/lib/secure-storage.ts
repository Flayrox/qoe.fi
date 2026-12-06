// =====================================================================
// 🔐 secure-storage — stockage local des jetons (natif + web)
// =====================================================================
// Les sessions Supabase et les jetons des comptes multiples ne doivent
// jamais atterrir dans AsyncStorage (fichier SQLite/plist en clair, lisible
// par une sauvegarde ou un appareil rooté). Sur natif :
//   • Expo SecureStore (Keychain iOS / Keystore Android) ;
//   • découpage en morceaux : la limite pratique Android est ~2 Ko ;
//   • migration transparente de l'ancien AsyncStorage puis effacement ;
//   • SecureStore indisponible (appareil sans verrou, erreur Keychain) :
//     repli en MÉMOIRE uniquement — jamais de persistance en clair.
// Sur web : sessionStorage (effacé à la fermeture de l'onglet), jamais
// localStorage. En SSR : mémoire.
// =====================================================================

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const META_PREFIX = 'qoe.secure.v1:';
const CHUNK_SIZE = 1800;
const MAX_CHUNKS = 128;

// Les jetons ne doivent pas migrer vers un autre appareil via une sauvegarde
// Keychain/iTunes : seul l'appareil qui s'est authentifié peut les relire.
const SECURE_OPTIONS = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};
// Une génération rend les écritures concurrentes sûres : l'ancien pointeur
// continue de lire ses anciens morceaux jusqu'au basculement du pointeur.
const GENERATION_RE = /^[a-z0-9]{6,32}$/;

type Backend = 'secure' | 'web' | 'memory';
type SecureMeta = { generation: string; chunks: number };

const memory = new Map<string, string>();
let backendPromise: Promise<Backend> | null = null;

function webStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function resolveBackend(): Promise<Backend> {
  if (backendPromise) return backendPromise;
  backendPromise = (async (): Promise<Backend> => {
    if (Platform.OS === 'web') {
      return webStorage() ? 'web' : 'memory';
    }
    try {
      return (await SecureStore.isAvailableAsync()) ? 'secure' : 'memory';
    } catch {
      return 'memory';
    }
  })();
  return backendPromise;
}

function parseMeta(raw: string | null): SecureMeta | null {
  if (!raw || !raw.startsWith(META_PREFIX)) return null;
  const rest = raw.slice(META_PREFIX.length);
  const separator = rest.indexOf(':');
  if (separator <= 0) return null;
  const generation = rest.slice(0, separator);
  const chunks = Number(rest.slice(separator + 1));
  if (
    !GENERATION_RE.test(generation) ||
    !Number.isInteger(chunks) ||
    chunks < 0 ||
    chunks > MAX_CHUNKS
  ) {
    return null;
  }
  return { generation, chunks };
}

function chunkKey(key: string, generation: string, index: number): string {
  return `${key}.${generation}.${index}`;
}

function newGeneration(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

async function readSecure(key: string): Promise<string | null> {
  const raw = await SecureStore.getItemAsync(key);
  const meta = parseMeta(raw);
  if (!meta) {
    // Valeur historique écrite directement, ou absence. Un pointeur
    // corrompu (préfixe présent mais invalide) ne doit jamais être rendu
    // comme une session : on le traite comme absent.
    if (raw && raw.startsWith(META_PREFIX)) return null;
    return raw;
  }
  if (meta.chunks === 0) return '';
  let value = '';
  for (let index = 0; index < meta.chunks; index++) {
    const chunk = await SecureStore.getItemAsync(chunkKey(key, meta.generation, index));
    if (chunk === null) return null;
    value += chunk;
  }
  return value;
}

async function writeSecure(key: string, value: string): Promise<void> {
  const previousRaw = await SecureStore.getItemAsync(key);
  const previous = parseMeta(previousRaw);
  const chunks: string[] = [];
  for (let offset = 0; offset < value.length; offset += CHUNK_SIZE) {
    chunks.push(value.slice(offset, offset + CHUNK_SIZE));
    if (chunks.length > MAX_CHUNKS) {
      throw new Error('secure-storage: valeur trop volumineuse');
    }
  }

  const generation = newGeneration();
  for (let index = 0; index < chunks.length; index++) {
    await SecureStore.setItemAsync(chunkKey(key, generation, index), chunks[index], SECURE_OPTIONS);
  }
  await SecureStore.setItemAsync(
    key,
    `${META_PREFIX}${generation}:${chunks.length}`,
    SECURE_OPTIONS
  );

  if (previous) {
    for (let index = 0; index < previous.chunks; index++) {
      await SecureStore.deleteItemAsync(chunkKey(key, previous.generation, index)).catch(
        () => undefined
      );
    }
  }
}

async function deleteSecure(key: string): Promise<void> {
  const meta = parseMeta(await SecureStore.getItemAsync(key));
  if (meta) {
    for (let index = 0; index < meta.chunks; index++) {
      await SecureStore.deleteItemAsync(chunkKey(key, meta.generation, index)).catch(
        () => undefined
      );
    }
  }
  await SecureStore.deleteItemAsync(key);
}

function readWeb(key: string): string | null {
  try {
    return webStorage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function writeWeb(key: string, value: string): boolean {
  try {
    const storage = webStorage();
    if (!storage) return false;
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function deleteWeb(key: string): void {
  try {
    webStorage()?.removeItem(key);
  } catch {
    // Quota/restrictions navigateur : la mémoire locale est déjà nettoyée.
  }
}

async function removeLegacy(key: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(key);
  } catch {
    // L'ancien stockage peut être indisponible : le nouveau est déjà écrit.
  }
}

/**
 * Adaptateur asynchrone compatible `SupportedStorage` de Supabase.
 * Toute erreur d'écriture native laisse la valeur en mémoire pour la session
 * courante : on ne bascule jamais vers AsyncStorage en clair.
 */
export const secureStorage = {
  async getItem(key: string): Promise<string | null> {
    const backend = await resolveBackend();
    if (backend === 'secure') {
      try {
        const value = await readSecure(key);
        if (value !== null) return value;
      } catch {
        return memory.get(key) ?? null;
      }
    } else if (backend === 'web') {
      const value = readWeb(key);
      if (value !== null) return value;
    } else {
      // Pas de coffre natif : on refuse de conserver les anciens jetons en
      // clair dans AsyncStorage. La session restera en mémoire seulement.
      await removeLegacy(key);
      return memory.get(key) ?? null;
    }

    // Migration unique depuis l'ancien stockage AsyncStorage (tokens en
    // clair). On n'efface qu'après une écriture sécurisée réussie.
    try {
      const legacy = await AsyncStorage.getItem(key);
      if (legacy === null) return null;
      if (backend === 'secure') {
        try {
          await writeSecure(key, legacy);
        } catch {
          // Écriture impossible : on garde l'ancienne valeur pour ne pas
          // déconnecter l'utilisateur, mais elle n'est pas répliquée.
          return legacy;
        }
      } else if (!writeWeb(key, legacy)) {
        return legacy;
      }
      memory.set(key, legacy);
      await removeLegacy(key);
      return legacy;
    } catch {
      return null;
    }
  },

  async setItem(key: string, value: string): Promise<void> {
    memory.set(key, value);
    const backend = await resolveBackend();
    if (backend === 'secure') {
      try {
        await writeSecure(key, value);
      } catch {
        // Keychain verrouillé / appareil non déverrouillé : session en
        // mémoire, aucune copie en clair sur disque.
      }
      return;
    }
    if (backend === 'web' && writeWeb(key, value)) return;
  },

  async removeItem(key: string): Promise<void> {
    memory.delete(key);
    const backend = await resolveBackend();
    if (backend === 'secure') {
      try {
        await deleteSecure(key);
      } catch {
        // Rien d'autre à supprimer de façon sûre.
      }
    } else if (backend === 'web') {
      deleteWeb(key);
    }
    await removeLegacy(key);
  },
};
