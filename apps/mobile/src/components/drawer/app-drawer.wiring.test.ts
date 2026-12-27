import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const source = readFileSync(fileURLToPath(new URL('./app-drawer.tsx', import.meta.url)), 'utf8');

describe('AppDrawer — swipe pleine largeur, seuils souples et coins constants', () => {
  it('autorise le swipe droite sur toute la largeur des onglets racine hors tab bar et filtres', () => {
    expect(source).not.toContain('EDGE_SWIPE_WIDTH');
    expect(source).toContain('touchY > height - tabBarGuardHeight');
    expect(source).toContain('isOnNotificationsTab');
    expect(source).toContain('isOnExploreTab');
    expect(source).toContain('horizontalLock.value > 0');
    expect(source).toContain('isStudioRootRoute');
    expect(source).toContain('enabled(isDrawerAllowedRoot || isDrawerActive)');
    expect(source).toContain('gesture.activeOffsetX(18)');
  });

  it('ouvre et ferme sans devoir tirer tout l’écran', () => {
    expect(source).toContain('OPEN_PROGRESS_THRESHOLD = 0.22');
    expect(source).toContain('CLOSE_PROGRESS_THRESHOLD = 0.78');
    expect(source).toContain('OPEN_VELOCITY_THRESHOLD = 220');
    expect(source).toContain('CLOSE_VELOCITY_THRESHOLD = 220');
  });

  it('conserve les coins continus arrondis dès le repos sans morphing carré → arrondi', () => {
    expect(source).toContain('DECK_RADIUS_IOS_ROUNDED = 48');
    expect(source).toContain("borderCurve: 'continuous'");
    expect(source).not.toContain('interpolate(progress.value, [0, 1], [0, DECK_RADIUS]');
  });

  it('embarque la physique 120 Hz : voile adaptatif clair/sombre, overdrag, parallaxe, haptique et ressort sec', () => {
    expect(source).toContain('rubberBandProgress');
    expect(source).toContain('SIDEBAR_REST_TRANSLATE_X = -38');
    expect(source).toContain('dimScrimStyle');
    expect(source).toContain(
      "const scrimColor = scheme === 'dark' ? palette.shadow : palette.background"
    );
    expect(source).toContain("playHaptic('Light')");
    expect(source).toContain('shouldOpen !== wasMostlyOpen && !crossedThreshold.value');
    expect(source).toContain('overshootClamping: true');
    expect(source).not.toContain('interpolate(progress.value, [0, 1], [1, 0.45]');
  });

  it('permet de manipuler le tiroir directement depuis la sidebar ouverte sans fermeture au relâchement', () => {
    expect(source).not.toContain('sidecarPressable');
    const gestureIdx = source.indexOf('<GestureDetector gesture={panGesture}>');
    const sidecarIdx = source.indexOf('styles.sidecarContainer');
    expect(gestureIdx).toBeGreaterThan(-1);
    expect(sidecarIdx).toBeGreaterThan(gestureIdx);
  });
});
