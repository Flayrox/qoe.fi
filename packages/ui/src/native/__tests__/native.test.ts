import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({
  AccessibilityInfo: {
    isReduceTransparencyEnabled: vi.fn().mockResolvedValue(false),
    addEventListener: vi.fn(() => ({ remove: vi.fn() })),
  },
  ActivityIndicator: 'ActivityIndicator',
  Platform: { OS: 'ios', Version: '26.0' },
  Pressable: 'Pressable',
  StyleSheet: { hairlineWidth: 0.5, create: (value: unknown) => value },
  Text: 'Text',
  View: 'View',
  useColorScheme: () => 'light',
}));
vi.mock('expo-blur', () => ({ BlurView: 'BlurView' }));
vi.mock('expo-glass-effect', () => ({
  GlassView: 'GlassView',
  GlassContainer: 'GlassContainer',
  isLiquidGlassAvailable: () => false,
  isGlassEffectAPIAvailable: () => false,
}));

import { getButtonAppearance, getIconButtonAppearance } from '../Button';
import { toneColor } from '../Text';
import {
  buildNativePalette,
  normalizeFontScale,
  resolveNativeTheme,
  scaleFontSize,
} from '../theme';
import {
  concentricRadius,
  NATIVE_AVATAR_SIZES,
  NATIVE_RADII,
  NATIVE_TEXT_VARIANTS,
} from '../tokens';

describe('palette native v2', () => {
  it('construit une palette claire pure et une palette sombre OLED #000000', () => {
    const light = buildNativePalette('light');
    const dark = buildNativePalette('dark');

    expect(light.background).toBe('#ffffff');
    expect(dark.background).toBe('#000000');
    expect(dark.card).toBe('#111114');
    expect(light.text).not.toBe(dark.text);
    expect(light.primary).toBe('#ee4b2b');
    expect(dark.primary).toBe('#f25a3c');
    expect(light.onPrimary).toBe('#ffffff');
    expect(dark.onPrimary).toBe('#ffffff');
    expect(Object.keys(light)).toEqual(Object.keys(dark));
  });

  it('expose tous les tokens v2 (surfaces, créateur, engagement, média, verre)', () => {
    const light = buildNativePalette('light');
    const dark = buildNativePalette('dark');

    expect(light.surfaceElevated).toBe('#f4f4f6');
    expect(dark.surfaceElevated).toBe('#1b1b1f');
    expect(light.surfaceSelected).toBe('#eaeaef');
    expect(dark.surfaceSelected).toBe('#26262c');
    expect(light.backgroundElement).toBe(light.surfaceElevated);
    expect(dark.backgroundSelected).toBe(dark.surfaceSelected);

    expect(light.creatorSurface).toBe('#f7f6f3');
    expect(dark.creatorSurface).toBe('#0e0e11');
    expect(light.creatorBorder).toBeTruthy();
    expect(dark.creatorBorder).toBeTruthy();

    expect(light.engagementLike).toBe('#ee4b2b');
    expect(dark.engagementLike).toBe('#ff5a45');
    expect(light.engagementRepost).toBe('#16a34a');
    expect(dark.engagementRepost).toBe('#22c55e');
    expect(light.engagementBookmark).toBe('#d97706');
    expect(dark.engagementBookmark).toBe('#fbbf24');

    expect(light.onMedia).toBe('#ffffff');
    expect(dark.onMedia).toBe('#ffffff');
    expect(light.mediaScrim).toBeTruthy();
    expect(light.glassHighlight).toBeTruthy();
    expect(dark.skeleton).toBe('#1b1b20');
  });

  it('unifie la marque : fin du Studio indigo (accent studio conserve le vermillon)', () => {
    const readerLight = buildNativePalette('light', false, 'reader');
    const studioLight = buildNativePalette('light', false, 'studio');
    const readerDark = buildNativePalette('dark', false, 'reader');
    const studioDark = buildNativePalette('dark', false, 'studio');

    expect(studioLight.primary).toBe(readerLight.primary);
    expect(studioLight.link).toBe(readerLight.link);
    expect(studioDark.primary).toBe(readerDark.primary);
    expect(studioDark.link).toBe(readerDark.link);
  });

  it('renforce les contrastes en mode contraste élevé (clair & sombre)', () => {
    const normal = buildNativePalette('light');
    const contrast = buildNativePalette('light', true);
    expect(contrast.text).toBe('#000000');
    expect(contrast.border).toBe('#000000');
    expect(contrast.borderStrong).toBe('#000000');
    expect(contrast.glass).toBe('#ffffff');
    expect(contrast.glassHighlight).toBe('transparent');
    expect(contrast.textSecondary).not.toBe(normal.textSecondary);

    const darkContrast = buildNativePalette('dark', true);
    expect(darkContrast.background).toBe('#000000');
    expect(darkContrast.text).toBe('#ffffff');
    expect(darkContrast.border).toBe('#ffffff');
    expect(darkContrast.primary).toBe('#ff6e52');
    expect(darkContrast.onPrimary).toBe('#000000');
    expect(darkContrast.glass).toBe('#141418');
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

  it('expose surfaceContext reader / creator sans altérer primary', () => {
    const reader = resolveNativeTheme({ mode: 'dark' });
    const creator = resolveNativeTheme({ mode: 'dark', surfaceContext: 'creator' });
    const legacyStudio = resolveNativeTheme({ mode: 'dark', accent: 'studio' });

    expect(reader.surfaceContext).toBe('reader');
    expect(creator.surfaceContext).toBe('creator');
    expect(legacyStudio.surfaceContext).toBe('creator');
    expect(creator.palette.primary).toBe(reader.palette.primary);
    expect(legacyStudio.palette.primary).toBe(reader.palette.primary);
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

describe('jetons v2 (rayons, avatars, typographie)', () => {
  it('définit les rayons concentriques et le calcul R_inner', () => {
    expect(NATIVE_RADII).toEqual({
      xs: 6,
      sm: 10,
      md: 14,
      lg: 18,
      xl: 28,
      pill: 999,
    });
    expect(concentricRadius(NATIVE_RADII.xl, 12)).toBe(16);
    expect(concentricRadius(NATIVE_RADII.md, 12)).toBe(6);
  });

  it('définit les 9 tailles d’avatars normalisées', () => {
    expect(NATIVE_AVATAR_SIZES).toEqual({
      '2xs': 20,
      tab: 26,
      xs: 28,
      sm: 32,
      feed: 40,
      md: 44,
      lg: 48,
      xl: 56,
      profile: 80,
    });
  });

  it('définit les variantes éditoriales Newsreader, stream et counter tabular-nums', () => {
    expect(NATIVE_TEXT_VARIANTS.editorialHero.fontFamily).toBe('Newsreader_700Bold');
    expect(NATIVE_TEXT_VARIANTS.editorialTitle.fontFamily).toBe('Newsreader_600SemiBold');
    expect(NATIVE_TEXT_VARIANTS.editorialSubtitle.fontFamily).toBe('Newsreader_500Medium');
    expect(NATIVE_TEXT_VARIANTS.editorialBody.fontFamily).toBe('Newsreader_400Regular');
    expect(NATIVE_TEXT_VARIANTS.editorialQuote.fontFamily).toBe('Newsreader_400Regular_Italic');
    expect(NATIVE_TEXT_VARIANTS.postBody.fontSize).toBe(15.5);
    expect(NATIVE_TEXT_VARIANTS.postBodyFocus.fontSize).toBe(17);
    expect(NATIVE_TEXT_VARIANTS.counter.tabularNums).toBe(true);
  });

  it('résout les nouveaux tons de texte (link, onMedia, onMediaMuted)', () => {
    const palette = buildNativePalette('dark');
    expect(toneColor('link', palette)).toBe(palette.link);
    expect(toneColor('onMedia', palette)).toBe(palette.onMedia);
    expect(toneColor('onMediaMuted', palette)).toBe(palette.onMediaMuted);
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
