import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HAPTIC_KINDS, playHaptic, type HapticKind } from './haptics';

const mocks = vi.hoisted(() => ({
  platformOS: 'ios' as 'ios' | 'android' | 'web',
  selectionAsync: vi.fn(),
  impactAsync: vi.fn(),
  notificationAsync: vi.fn(),
  performAndroidHapticsAsync: vi.fn(),
}));

vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return mocks.platformOS;
    },
  },
}));

vi.mock('expo-haptics', () => ({
  selectionAsync: mocks.selectionAsync,
  impactAsync: mocks.impactAsync,
  notificationAsync: mocks.notificationAsync,
  performAndroidHapticsAsync: mocks.performAndroidHapticsAsync,
  ImpactFeedbackStyle: {
    Light: 'light',
    Medium: 'medium',
    Heavy: 'heavy',
    Soft: 'soft',
    Rigid: 'rigid',
  },
  NotificationFeedbackType: {
    Success: 'success',
    Warning: 'warning',
    Error: 'error',
  },
  AndroidHaptics: {
    Segment_Tick: 'segment-tick',
    Virtual_Key: 'virtual-key',
    Context_Click: 'context-click',
    Long_Press: 'long-press',
    Confirm: 'confirm',
    Reject: 'reject',
    Toggle_On: 'toggle-on',
    Toggle_Off: 'toggle-off',
  },
}));

describe('playHaptic', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.platformOS = 'ios';
    mocks.selectionAsync.mockResolvedValue(undefined);
    mocks.impactAsync.mockResolvedValue(undefined);
    mocks.notificationAsync.mockResolvedValue(undefined);
    mocks.performAndroidHapticsAsync.mockResolvedValue(undefined);
  });

  it('expose tout le vocabulaire haptique canonique (10 types)', () => {
    expect(HAPTIC_KINDS).toEqual([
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
    ]);
  });

  it('mappe chaque type sur la primitive iOS appropriée', () => {
    mocks.platformOS = 'ios';

    playHaptic('Selection');
    expect(mocks.selectionAsync).toHaveBeenCalledTimes(1);

    playHaptic('Light');
    expect(mocks.impactAsync).toHaveBeenLastCalledWith('light');

    playHaptic('Medium');
    expect(mocks.impactAsync).toHaveBeenLastCalledWith('medium');

    playHaptic('Rigid');
    expect(mocks.impactAsync).toHaveBeenLastCalledWith('rigid');

    playHaptic('Heavy');
    expect(mocks.impactAsync).toHaveBeenLastCalledWith('heavy');

    playHaptic('ToggleOn');
    expect(mocks.impactAsync).toHaveBeenLastCalledWith('light');

    playHaptic('ToggleOff');
    expect(mocks.impactAsync).toHaveBeenLastCalledWith('soft');

    playHaptic('Success');
    expect(mocks.notificationAsync).toHaveBeenLastCalledWith('success');

    playHaptic('Warning');
    expect(mocks.notificationAsync).toHaveBeenLastCalledWith('warning');

    playHaptic('Error');
    expect(mocks.notificationAsync).toHaveBeenLastCalledWith('error');

    expect(mocks.performAndroidHapticsAsync).not.toHaveBeenCalled();
  });

  it('utilise Light par défaut quand aucun type n’est fourni', () => {
    mocks.platformOS = 'ios';
    playHaptic();
    expect(mocks.impactAsync).toHaveBeenCalledWith('light');
  });

  it('mappe chaque type sur performAndroidHapticsAsync (zéro Vibration.vibrate)', () => {
    mocks.platformOS = 'android';

    const expected: Record<HapticKind, string> = {
      Selection: 'segment-tick',
      Light: 'virtual-key',
      Medium: 'context-click',
      Rigid: 'long-press',
      Heavy: 'long-press',
      Success: 'confirm',
      Warning: 'reject',
      Error: 'reject',
      ToggleOn: 'toggle-on',
      ToggleOff: 'toggle-off',
    };

    for (const [kind, androidEffect] of Object.entries(expected) as [HapticKind, string][]) {
      mocks.performAndroidHapticsAsync.mockClear();
      playHaptic(kind);
      expect(mocks.performAndroidHapticsAsync).toHaveBeenCalledTimes(1);
      expect(mocks.performAndroidHapticsAsync).toHaveBeenCalledWith(androidEffect);
    }

    expect(mocks.selectionAsync).not.toHaveBeenCalled();
    expect(mocks.impactAsync).not.toHaveBeenCalled();
    expect(mocks.notificationAsync).not.toHaveBeenCalled();
  });

  it('est un no-op silencieux sur Web', () => {
    mocks.platformOS = 'web';

    for (const kind of HAPTIC_KINDS) {
      playHaptic(kind);
    }

    expect(mocks.selectionAsync).not.toHaveBeenCalled();
    expect(mocks.impactAsync).not.toHaveBeenCalled();
    expect(mocks.notificationAsync).not.toHaveBeenCalled();
    expect(mocks.performAndroidHapticsAsync).not.toHaveBeenCalled();
  });

  it('avale silencieusement un rejet de promesse natif', async () => {
    mocks.platformOS = 'android';
    mocks.performAndroidHapticsAsync.mockRejectedValueOnce(new Error('No vibrator hardware'));

    expect(() => playHaptic('Success')).not.toThrow();
    await Promise.resolve();
  });
});
