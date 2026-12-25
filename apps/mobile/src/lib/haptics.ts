// =====================================================================
// 📳 haptics.ts — Retour haptique cross-platform (iOS + Android hardware)
// =====================================================================
// Source unique pour 100 % des retours tactiles de l'application mobile.
// - iOS     : UISelectionFeedbackGenerator / UIImpactFeedbackGenerator /
//             UINotificationFeedbackGenerator via `expo-haptics`.
// - Android : moteurs haptiques matériels via
//             `Haptics.performAndroidHapticsAsync(AndroidHaptics.*)`
//             (zéro `Vibration.vibrate`, aucune permission VIBRATE requise).
// - Web     : no-op silencieux.
// =====================================================================

import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

export type HapticKind =
  | 'Selection'
  | 'Light'
  | 'Medium'
  | 'Rigid'
  | 'Heavy'
  | 'Success'
  | 'Warning'
  | 'Error'
  | 'ToggleOn'
  | 'ToggleOff';

export const HAPTIC_KINDS: readonly HapticKind[] = [
  'Selection',
  'Light',
  'Medium',
  'Rigid',
  'Heavy',
  'Success',
  'Warning',
  'Error',
  'ToggleOn',
  'ToggleOff',
] as const;

const ANDROID_HAPTICS_MAP: Record<HapticKind, Haptics.AndroidHaptics> = {
  Selection: Haptics.AndroidHaptics.Segment_Tick,
  Light: Haptics.AndroidHaptics.Virtual_Key,
  Medium: Haptics.AndroidHaptics.Context_Click,
  Rigid: Haptics.AndroidHaptics.Long_Press,
  Heavy: Haptics.AndroidHaptics.Long_Press,
  Success: Haptics.AndroidHaptics.Confirm,
  Warning: Haptics.AndroidHaptics.Reject,
  Error: Haptics.AndroidHaptics.Reject,
  ToggleOn: Haptics.AndroidHaptics.Toggle_On,
  ToggleOff: Haptics.AndroidHaptics.Toggle_Off,
};

function swallow(promise: Promise<void> | undefined): void {
  if (promise && typeof promise.catch === 'function') {
    void promise.catch(() => {
      // Simulateur ou appareil sans moteur haptique : no-op silencieux.
    });
  }
}

/** Joue un retour haptique matériel si disponible. No-op silencieux sinon. */
export function playHaptic(kind: HapticKind = 'Light'): void {
  if (Platform.OS === 'ios') {
    switch (kind) {
      case 'Selection':
        swallow(Haptics.selectionAsync());
        break;
      case 'Light':
        swallow(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
        break;
      case 'Medium':
        swallow(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
        break;
      case 'Rigid':
        swallow(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid));
        break;
      case 'Heavy':
        swallow(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy));
        break;
      case 'Success':
        swallow(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
        break;
      case 'Warning':
        swallow(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
        break;
      case 'Error':
        swallow(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
        break;
      case 'ToggleOn':
        swallow(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
        break;
      case 'ToggleOff':
        swallow(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft));
        break;
    }
    return;
  }

  if (Platform.OS === 'android') {
    const effect = ANDROID_HAPTICS_MAP[kind] ?? Haptics.AndroidHaptics.Virtual_Key;
    swallow(Haptics.performAndroidHapticsAsync(effect));
  }
  // Web et autres plateformes : no-op silencieux.
}
