import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { platformState, glassRuntimeState } = vi.hoisted(() => ({
  platformState: { OS: 'ios' as string, Version: '26.0' as string | number },
  glassRuntimeState: { liquid: true, api: true },
}));

vi.mock('react-native', () => ({
  AccessibilityInfo: {
    isReduceTransparencyEnabled: vi.fn().mockResolvedValue(false),
    addEventListener: vi.fn(() => ({ remove: vi.fn() })),
  },
  Platform: platformState,
  StyleSheet: { create: (value: unknown) => value, hairlineWidth: 0.5 },
  View: ({ children, pointerEvents }: Record<string, unknown>) =>
    React.createElement(
      'div',
      {
        'data-rn': 'View',
        'data-pointer-events': pointerEvents ? String(pointerEvents) : undefined,
      },
      children as React.ReactNode
    ),
  useColorScheme: () => 'light',
}));

vi.mock('expo-blur', () => ({
  BlurView: ({ children, tint, blurMethod }: Record<string, unknown>) =>
    React.createElement(
      'div',
      {
        'data-expo': 'BlurView',
        'data-tint': tint ? String(tint) : undefined,
        'data-blur-method': blurMethod ? String(blurMethod) : undefined,
      },
      children as React.ReactNode
    ),
}));

vi.mock('expo-glass-effect', () => ({
  GlassView: ({
    children,
    colorScheme,
    glassEffectStyle,
    isInteractive,
  }: Record<string, unknown>) =>
    React.createElement(
      'div',
      {
        'data-expo': 'GlassView',
        'data-scheme': colorScheme ? String(colorScheme) : undefined,
        'data-glass-style': glassEffectStyle ? String(glassEffectStyle) : undefined,
        'data-interactive': isInteractive ? 'true' : 'false',
      },
      children as React.ReactNode
    ),
  GlassContainer: ({ children, spacing }: Record<string, unknown>) =>
    React.createElement(
      'div',
      {
        'data-expo': 'GlassContainer',
        'data-spacing': spacing !== undefined ? String(spacing) : undefined,
      },
      children as React.ReactNode
    ),
  isLiquidGlassAvailable: () => glassRuntimeState.liquid,
  isGlassEffectAPIAvailable: () => glassRuntimeState.api,
}));

import {
  NATIVE_GLASS_RECIPE,
  NativeGlassGroup,
  NativeGlassSurface,
  NativeGlassView,
  resolveGlassRenderMode,
  resolveGlassTone,
} from '../Glass';
import { NativeUIProvider } from '../theme';

describe('verre liquide partagé v2 (5 paliers)', () => {
  beforeEach(() => {
    platformState.OS = 'ios';
    platformState.Version = '26.0';
    glassRuntimeState.liquid = true;
    glassRuntimeState.api = true;
  });

  it('conserve les paramètres de recette barre & bouton', () => {
    expect(NATIVE_GLASS_RECIPE.bar.intensity).toBe(30);
    expect(NATIVE_GLASS_RECIPE.bar.borderRadius).toBe(36);
    expect(NATIVE_GLASS_RECIPE.bar.thickness).toBe(1.35);
    expect(NATIVE_GLASS_RECIPE.bar.edgeReflectionStrength).toBe(1.0);
    expect(NATIVE_GLASS_RECIPE.bar.refraction).toBe(true);
    expect(NATIVE_GLASS_RECIPE.bar.tilt).toBe(false);
    expect(NATIVE_GLASS_RECIPE.button.intensity).toBe(35);
    expect(NATIVE_GLASS_RECIPE.button.thickness).toBe(1.4);
  });

  it('dérive les teintes verre depuis @qoe/theme/native', () => {
    const light = resolveGlassTone(false);
    const dark = resolveGlassTone(true);

    expect(light.tintColor).toBe('rgba(255, 255, 255, 0.58)');
    expect(dark.tintColor).toBe('rgba(22, 22, 26, 0.56)');
    expect(light.borderColor).toBe('rgba(0, 0, 0, 0.08)');
    expect(dark.borderColor).toBe('rgba(255, 255, 255, 0.13)');
    expect(light.highlightColor).not.toBe(dark.highlightColor);
    expect(light.strongHighlightColor).not.toBe(dark.strongHighlightColor);
  });

  it('résout les 5 paliers OS + priorité absolue à l’accessibilité', () => {
    // Palier 1 : iOS 26+ natif
    expect(
      resolveGlassRenderMode({
        os: 'ios',
        liquidGlassAvailable: true,
        glassApiAvailable: true,
      })
    ).toBe('ios-liquid');

    // Palier 2 : iOS < 26 ou forceBlurFallback
    expect(
      resolveGlassRenderMode({
        os: 'ios',
        liquidGlassAvailable: false,
        glassApiAvailable: false,
      })
    ).toBe('ios-blur');
    expect(
      resolveGlassRenderMode({
        os: 'ios',
        liquidGlassAvailable: true,
        glassApiAvailable: true,
        forceBlurFallback: true,
      })
    ).toBe('ios-blur');

    // Palier 3 : Android 13+ (M3 tonal par défaut, expo-blur si blurTarget et tier != tonal)
    expect(resolveGlassRenderMode({ os: 'android', androidApiLevel: 34, tier: 'chrome' })).toBe(
      'android-tonal'
    );
    expect(
      resolveGlassRenderMode({
        os: 'android',
        androidApiLevel: 34,
        tier: 'chrome',
        hasBlurTarget: true,
      })
    ).toBe('android-blur');
    expect(
      resolveGlassRenderMode({
        os: 'android',
        androidApiLevel: 34,
        tier: 'tonal',
        hasBlurTarget: true,
      })
    ).toBe('android-tonal');

    // Palier 4 : Android < 13 (API 30 sans blur temps réel, API 31+ avec blurTarget)
    expect(
      resolveGlassRenderMode({
        os: 'android',
        androidApiLevel: 30,
        tier: 'hero',
        hasBlurTarget: true,
      })
    ).toBe('android-tonal');
    expect(
      resolveGlassRenderMode({
        os: 'android',
        androidApiLevel: 31,
        tier: 'hero',
        hasBlurTarget: true,
      })
    ).toBe('android-blur');

    // Palier 5 : Web
    expect(resolveGlassRenderMode({ os: 'web' })).toBe('web-backdrop');

    // Accessibilité : opaque partout, y compris sur iOS 26+
    expect(
      resolveGlassRenderMode({
        os: 'ios',
        liquidGlassAvailable: true,
        glassApiAvailable: true,
        reduceTransparency: true,
      })
    ).toBe('opaque');
    expect(
      resolveGlassRenderMode({
        os: 'ios',
        liquidGlassAvailable: true,
        glassApiAvailable: true,
        highContrast: true,
      })
    ).toBe('opaque');
  });

  it('rend GlassContainer et GlassView natifs sur iOS 26+ avec colorScheme sans double liseré ni bordure', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        NativeUIProvider,
        { mode: 'dark' },
        React.createElement(
          NativeGlassGroup,
          { spacing: 12 },
          React.createElement(
            NativeGlassSurface,
            { borderRadius: 28, interactive: true },
            React.createElement('span', null, 'Chrome')
          )
        )
      )
    );

    expect(html).toContain('data-expo="GlassContainer"');
    expect(html).toContain('data-spacing="12"');
    expect(html).toContain('data-expo="GlassView"');
    expect(html).toContain('data-scheme="dark"');
    expect(html).toContain('data-interactive="true"');
    expect(html).not.toContain('data-expo="BlurView"');
    // Aucun double liseré/bordure ajouté par-dessus UIGlassEffect
    expect(html).not.toContain('data-pointer-events="none"');
  });

  it('rend expo-blur sur iOS < 26 et surface M3 / opaque sur Android & highContrast', () => {
    glassRuntimeState.liquid = false;
    glassRuntimeState.api = false;
    const iosLegacyHtml = renderToStaticMarkup(
      React.createElement(
        NativeUIProvider,
        { mode: 'dark' },
        React.createElement(
          NativeGlassSurface,
          { borderRadius: 28 },
          React.createElement('span', null, 'Legacy iOS')
        )
      )
    );
    expect(iosLegacyHtml).toContain('data-expo="BlurView"');
    expect(iosLegacyHtml).toContain('data-tint="systemThinMaterialDark"');
    expect(iosLegacyHtml).toContain('data-pointer-events="none"');

    glassRuntimeState.liquid = true;
    glassRuntimeState.api = true;
    const hcHtml = renderToStaticMarkup(
      React.createElement(
        NativeUIProvider,
        { mode: 'dark', highContrast: true },
        React.createElement(
          NativeGlassGroup,
          { spacing: 12 },
          React.createElement(
            NativeGlassSurface,
            { borderRadius: 28 },
            React.createElement('span', null, 'Opaque')
          )
        )
      )
    );

    expect(hcHtml).not.toContain('data-expo="GlassContainer"');
    expect(hcHtml).not.toContain('data-expo="GlassView"');
    expect(hcHtml).not.toContain('data-expo="BlurView"');

    platformState.OS = 'android';
    platformState.Version = 34;
    const androidHtml = renderToStaticMarkup(
      React.createElement(
        NativeUIProvider,
        { mode: 'dark' },
        React.createElement(
          NativeGlassView,
          { tier: 'hero', borderRadius: 28 },
          React.createElement('span', null, 'M3')
        )
      )
    );
    expect(androidHtml).not.toContain('data-expo="GlassView"');
    expect(androidHtml).toContain('data-rn="View"');
  });
});
