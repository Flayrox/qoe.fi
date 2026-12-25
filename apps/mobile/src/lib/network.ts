// =====================================================================
// 🌐 network.ts — état réseau partagé avec TanStack Query
// =====================================================================
// NetInfo expose la connectivité réelle (Wi-Fi/cellulaire + reachability).
// onlineManager met en pause les requêtes hors ligne et les rejoue au retour
// du réseau quand la fenêtre/application redevient active.
// =====================================================================

import NetInfo from '@react-native-community/netinfo';
import { onlineManager } from '@tanstack/react-query';

export interface NetworkStateLike {
  isConnected: boolean | null;
  isInternetReachable: boolean | null;
}

/** Vrai tant qu'aucune indication ne prouve la coupure (état initial null). */
export function isOnlineState(state: NetworkStateLike): boolean {
  return state.isConnected !== false && state.isInternetReachable !== false;
}

let started = false;
let unsubscribeNetInfo: (() => void) | null = null;

/** Branche NetInfo sur onlineManager. Idempotent ; renvoie un désabonnement. */
export function initNetworkManager(): () => void {
  if (started) return () => {};
  started = true;
  onlineManager.setEventListener((setOnline) => {
    unsubscribeNetInfo = NetInfo.addEventListener((state) => {
      setOnline(isOnlineState(state));
    });
    return () => {
      unsubscribeNetInfo?.();
      unsubscribeNetInfo = null;
    };
  });
  return () => {
    started = false;
    unsubscribeNetInfo?.();
    unsubscribeNetInfo = null;
  };
}
