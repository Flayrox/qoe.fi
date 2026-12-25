// Persistance des brouillons du composer (AsyncStorage, jamais envoyés au serveur).
import AsyncStorage from '@react-native-async-storage/async-storage';

import { listDrafts, restoreDrafts } from './drafts';

const STORAGE_KEY = 'qoe.compose.drafts';

export async function hydrateDrafts(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) restoreDrafts(parsed);
  } catch {
    // stockage corrompu ou indisponible : on repart d'un registre vide
  }
}

export async function persistDrafts(): Promise<void> {
  try {
    const list = listDrafts();
    if (list.length === 0) {
      await AsyncStorage.removeItem(STORAGE_KEY);
      return;
    }
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // stockage indisponible : le brouillon reste en mémoire pour la session
  }
}
