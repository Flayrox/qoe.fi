import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator',
  Platform: { OS: 'ios' },
  Pressable: 'Pressable',
  StyleSheet: { hairlineWidth: 0.5, create: (value: unknown) => value },
  Text: 'Text',
  View: 'View',
  useColorScheme: () => 'light',
}));
vi.mock('expo-blur', () => ({ BlurView: 'BlurView' }));
vi.mock('react-native-liquid-glassmorphism', () => ({ LiquidGlassView: 'LiquidGlassView' }));

import { getButtonAppearance, getIconButtonAppearance } from '../Button';
import {
  buildNativePalette,
  normalizeFontScale,
  resolveNativeTheme,
  scaleFontSize,
} from '../theme';

describe('palette native', () => {
  it('construit une palette claire et sombre depuis les jetons partagés', () => {
    const light = buildNativePalette('light');
    const dark = buildNativePalette('dark');

    expect(light.background).not.toBe(dark.background);
    expect(light.text).not.toBe(dark.text);
    expect(light.primary).toBeTruthy();
    expect(light.onPrimary).toBeTruthy();
    expect(dark.primary).toBe(light.primary);
    expect(Object.keys(light)).toEqual(Object.keys(dark));
  });

  it('renforce les contrastes en mode contraste élevé', () => {
    const normal = buildNativePalette('light');
    const contrast = buildNativePalette('light', true);
    expect(contrast.text).toBe('#000000');
    expect(contrast.border).toBe('#000000');
    expect(contrast.textSecondary).not.toBe(normal.textSecondary);

    const darkContrast = buildNativePalette('dark', true);
    expect(darkContrast.text).toBe('#ffffff');
    expect(darkContrast.border).toBe('#ffffff');
  });
});

describe('thème natif résolu', () => {
  it('suit le système en mode system', () => {
    expect(resolveNativeTheme({ mode: 'system', systemScheme: 'dark' }).scheme).toBe('dark');
    expect(resolveNativeTheme({ mode: 'system', systemScheme: 'light' }).scheme).toBe('light');
  });

  it('force le mode clair ou sombre', () => {
    expect(resolveNativeTheme({ mode: 'dark', systemScheme: 'light' }).scheme).toBe('dark');
    expect(resolveNativeTheme({ mode: 'light', systemScheme: 'dark' }).scheme).toBe('light');
  });

  it('transmet le contraste, les animations réduites et l’échelle de texte', () => {
    const theme = resolveNativeTheme({
      mode: 'light',
      highContrast: true,
      fontScale: 1.25,
      reduceMotion: true,
    });
    expect(theme.highContrast).toBe(true);
    expect(theme.reduceMotion).toBe(true);
    expect(theme.fontScale).toBe(1.25);
    expect(theme.font(16)).toBe(20);
  });
});

describe('échelle de texte', () => {
  it('normalise les valeurs invalides vers 1 et borne les extrêmes', () => {
    expect(normalizeFontScale(null)).toBe(1);
    expect(normalizeFontScale(undefined)).toBe(1);
    expect(normalizeFontScale(0)).toBe(1);
    expect(normalizeFontScale(-20)).toBe(1);
    expect(normalizeFontScale(Number.NaN)).toBe(1);
    expect(normalizeFontScale(125)).toBe(1.25);
    expect(normalizeFontScale(10)).toBe(0.8);
    expect(normalizeFontScale(500)).toBe(1.6);
  });

  it('applique l’échelle avec un arrondi à 0,1', () => {
    expect(scaleFontSize(16, 1)).toBe(16);
    expect(scaleFontSize(15, 1.1)).toBe(16.5);
    expect(scaleFontSize(13, 1.25)).toBe(16.3);
  });
});

describe('apparence des boutons', () => {
  const palette = buildNativePalette('light');

  it('distingue normal, pressé, désactivé et chargement', () => {
    const normal = getButtonAppearance('primary', 'default', palette);
    const pressed = getButtonAppearance('primary', 'pressed', palette);
    const disabled = getButtonAppearance('primary', 'disabled', palette);
    const loading = getButtonAppearance('primary', 'loading', palette);

    expect(normal.opacity).toBe(1);
    expect(normal.backgroundColor).not.toBe(pressed.backgroundColor);
    expect(pressed.backgroundColor).toBe(palette.primaryPressed);
    expect(disabled.opacity).toBeLessThan(1);
    expect(loading.opacity).toBeLessThan(1);
    expect(loading.backgroundColor).toBe(normal.backgroundColor);
  });

  it('donne une apparence propre à chaque variante', () => {
    const secondary = getButtonAppearance('secondary', 'default', palette);
    const outline = getButtonAppearance('outline', 'default', palette);
    const ghost = getButtonAppearance('ghost', 'default', palette);
    const destructive = getButtonAppearance('destructive', 'default', palette);
    const destructivePressed = getButtonAppearance('destructive', 'pressed', palette);

    expect(secondary.backgroundColor).toBe(palette.backgroundElement);
    expect(secondary.textColor).toBe(palette.text);
    expect(outline.backgroundColor).toBe('transparent');
    expect(outline.borderColor).toBe(palette.borderStrong);
    expect(ghost.backgroundColor).toBe('transparent');
    expect(ghost.textColor).toBe(palette.primary);
    expect(destructive.backgroundColor).toBe(palette.destructive);
    expect(destructivePressed.backgroundColor).toBe(palette.destructivePressed);
  });

  it('gère les états des boutons d’icône', () => {
    const normal = getIconButtonAppearance('primary', 'default', palette);
    const pressed = getIconButtonAppearance('primary', 'pressed', palette);
    const disabled = getIconButtonAppearance('primary', 'disabled', palette);
    const outline = getIconButtonAppearance('outline', 'default', palette);

    expect(normal.iconColor).toBe(palette.onPrimary);
    expect(pressed.backgroundColor).toBe(palette.primaryPressed);
    expect(disabled.opacity).toBeLessThan(1);
    expect(outline.borderWidth).toBe(1);
    expect(outline.borderColor).toBe(palette.borderStrong);
  });
});
