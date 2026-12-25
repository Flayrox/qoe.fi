import { describe, expect, it } from 'vitest';

import { nativeHighContrastTokens, nativeTokens } from '../native';

describe('@qoe/theme/native v2', () => {
  it('expose un fond blanc pur en clair et noir OLED #000000 en sombre', () => {
    expect(nativeTokens.light.background).toBe('#ffffff');
    expect(nativeTokens.light.surface0).toBe('#ffffff');
    expect(nativeTokens.dark.background).toBe('#000000');
    expect(nativeTokens.dark.surface0).toBe('#000000');
    expect(nativeTokens.dark.card).toBe('#111114');
  });

  it('expose les accents vermillon uniques et les tokens créateur sans indigo', () => {
    expect(nativeTokens.light.primary).toBe('#ee4b2b');
    expect(nativeTokens.dark.primary).toBe('#f25a3c');
    expect(nativeTokens.light.creatorSurface).toBe('#f7f6f3');
    expect(nativeTokens.dark.creatorSurface).toBe('#0e0e11');
    expect(nativeTokens.light.creatorBorder).toBeTruthy();
    expect(nativeTokens.dark.creatorBorder).toBeTruthy();
  });

  it('expose les jetons d’engagement, média, verre et squelette avec parité clair/sombre', () => {
    expect(Object.keys(nativeTokens.light)).toEqual(Object.keys(nativeTokens.dark));
    expect(Object.keys(nativeHighContrastTokens.light)).toEqual(
      Object.keys(nativeHighContrastTokens.dark)
    );

    expect(nativeTokens.light.engagementLike).toBe('#ee4b2b');
    expect(nativeTokens.dark.engagementLike).toBe('#ff5a45');
    expect(nativeTokens.light.onMedia).toBe('#ffffff');
    expect(nativeTokens.dark.onMedia).toBe('#ffffff');
    expect(nativeTokens.light.glassHighlight).toBeTruthy();
    expect(nativeTokens.dark.glassHighlight).toBeTruthy();
    expect(nativeTokens.light.skeleton).toBe('#efeff2');
    expect(nativeTokens.dark.skeleton).toBe('#1b1b20');
  });

  it('définit le contraste renforcé clair et sombre', () => {
    expect(nativeHighContrastTokens.light.text).toBe('#000000');
    expect(nativeHighContrastTokens.light.border).toBe('#000000');
    expect(nativeHighContrastTokens.light.glass).toBe('#ffffff');
    expect(nativeHighContrastTokens.light.glassHighlight).toBe('transparent');

    expect(nativeHighContrastTokens.dark.text).toBe('#ffffff');
    expect(nativeHighContrastTokens.dark.border).toBe('#ffffff');
    expect(nativeHighContrastTokens.dark.primary).toBe('#ff6e52');
    expect(nativeHighContrastTokens.dark.onPrimary).toBe('#000000');
    expect(nativeHighContrastTokens.dark.glass).toBe('#141418');
  });
});
