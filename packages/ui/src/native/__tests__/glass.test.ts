import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({
  Platform: { OS: 'web' },
  StyleSheet: { create: (value: unknown) => value, hairlineWidth: 0.5 },
  View: 'View',
  useColorScheme: () => 'light',
}));
vi.mock('expo-blur', () => ({ BlurView: 'BlurView' }));
vi.mock('react-native-liquid-glassmorphism', () => ({ LiquidGlassView: 'LiquidGlassView' }));

import { NATIVE_GLASS_RECIPE, resolveGlassTone } from '../Glass';

describe('verre liquide partagé', () => {
  it('reprend les paramètres réels du LiquidTabBar', () => {
    expect(NATIVE_GLASS_RECIPE.bar.intensity).toBe(30);
    expect(NATIVE_GLASS_RECIPE.bar.borderRadius).toBe(36);
    expect(NATIVE_GLASS_RECIPE.bar.thickness).toBe(1.35);
    expect(NATIVE_GLASS_RECIPE.bar.edgeReflectionStrength).toBe(1.0);
    expect(NATIVE_GLASS_RECIPE.bar.refraction).toBe(true);
    expect(NATIVE_GLASS_RECIPE.bar.tilt).toBe(false);
    expect(NATIVE_GLASS_RECIPE.button.intensity).toBe(35);
    expect(NATIVE_GLASS_RECIPE.button.thickness).toBe(1.4);
  });

  it('donne les teintes exactes clair et sombre (teinte 40 %)', () => {
    const light = resolveGlassTone(false);
    const dark = resolveGlassTone(true);

    expect(light.tintColor).toBe('rgba(255, 255, 255, 0.40)');
    expect(dark.tintColor).toBe('rgba(20, 20, 26, 0.40)');
    expect(light.borderColor).toBe('rgba(0, 0, 0, 0.08)');
    expect(dark.borderColor).toBe('rgba(255, 255, 255, 0.11)');
    expect(light.highlightColor).not.toBe(dark.highlightColor);
    expect(light.strongHighlightColor).not.toBe(dark.strongHighlightColor);
  });
});
