// =====================================================================
// 👋 welcome-storage — persistance navigateur de la visite guidée
// =====================================================================
// Même discipline que les autres stockages locaux : lecture et écriture
// protégées (navigation privée Safari lève une SecurityError). En cas de
// refus, la visite reste affichée sans casser la page.
// =====================================================================

import {
  WELCOME_STORAGE_KEY,
  parseWelcomeState,
  serializeWelcomeState,
  type WelcomeState,
} from '@qoe/config/welcome';

export function readWelcomeState(): WelcomeState | null {
  if (typeof window === 'undefined') return null;
  try {
    return parseWelcomeState(window.localStorage.getItem(WELCOME_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function writeWelcomeState(state: WelcomeState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WELCOME_STORAGE_KEY, serializeWelcomeState(state));
  } catch {
    // Stockage refusé : le parcours reste purement local à la visite.
  }
}
