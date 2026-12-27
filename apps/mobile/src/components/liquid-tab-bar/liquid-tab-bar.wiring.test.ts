import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// 🔒 La tab bar est le seul chemin de navigation principal : sans rôle ni
// libellé, VoiceOver/TalkBack n'annoncent rien et l'app n'est pas utilisable
// au lecteur d'écran. Ce test vérifie aussi l'architecture Liquid Glass v2
// (NativeGlassGroup, vrais non-lus, zéro BlurView empilé, zéro hex brut).
const source = readFileSync(fileURLToPath(new URL('./LiquidTabBar.tsx', import.meta.url)), 'utf8');

describe('LiquidTabBar — navigation annonçable et Liquid Glass v2', () => {
  it('chaque onglet expose un rôle, un libellé traduit et son état sélectionné', () => {
    expect(source).toContain('accessibilityRole="button"');
    expect(source).toContain('accessibilityLabel={TAB_LABELS[route.name]');
    expect(source).toContain('accessibilityState={{ selected: isFocused }}');
  });

  it('le bouton composer / mentionner est annoncé et traduit', () => {
    expect(source).toContain("t('tabs.compose'");
    expect(source).toContain("t('profile.mention_user'");
    expect(source).toContain('accessibilityLabel={composeA11yLabel}');
  });

  it('utilise NativeGlassGroup + NativeGlassSurface tier hero sans BlurView empilé', () => {
    expect(source).toContain('NativeGlassGroup');
    expect(source).toContain('NativeGlassSurface');
    expect(source).toContain('tier="hero"');
    expect(source).not.toContain('PROGRESSIVE_BLUR_STEPS');
    expect(source).not.toContain('BlurView');
    expect(source).not.toContain('OPTICAL_SHIFT');
  });

  it('branche le vrai compteur non-lu, playHaptic et zéro hex brut', () => {
    expect(source).toContain('getUnreadNotificationCount');
    expect(source).toContain('playHaptic');
    expect(source).not.toContain('expo-haptics');
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it('conserve le rendu Liquid Glass iOS 26 sans pill opaque ni variante clear sombre', () => {
    expect(source).toContain('backgroundColor: palette.scrim');
    expect(source).toContain('resolvedGlassTintColor');
    expect(source).toContain('const pillOpacity = useSharedValue(0)');
    expect(source).not.toContain('palette.surfaceSelected');
    expect(source).not.toContain("scheme === 'dark' ? 'clear'");
  });
});
