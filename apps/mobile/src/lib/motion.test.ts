import { describe, expect, it, vi } from 'vitest';
import {
  REDUCED_MOTION_MAX_DURATION_MS,
  SPRING_DISMISS,
  SPRING_ELASTIC,
  SPRING_FLUID,
  SPRING_SNAPPY,
  TIMING_MICRO,
  TIMING_REDUCED,
  resolveMotionDuration,
} from './motion';

const bezierSpy = vi.hoisted(() =>
  vi.fn((x1: number, y1: number, x2: number, y2: number) => ({
    __curve: [x1, y1, x2, y2],
    factory: () => (t: number) => t,
  }))
);

vi.mock('react-native-reanimated', () => ({
  Easing: {
    bezier: bezierSpy,
  },
}));

describe('motion — constantes Reanimated 4', () => {
  it('expose les ressorts calibrés de la spécification UX', () => {
    expect(SPRING_SNAPPY).toEqual({ damping: 24, stiffness: 320, mass: 0.6 });
    expect(SPRING_ELASTIC).toEqual({ damping: 14, stiffness: 280, mass: 0.55 });
    expect(SPRING_FLUID).toEqual({ damping: 28, stiffness: 220, mass: 0.85 });
    expect(SPRING_DISMISS).toEqual({ damping: 26, stiffness: 260, mass: 0.7 });
  });

  it('fige les objets de ressorts et timings contre toute mutation', () => {
    expect(Object.isFrozen(SPRING_SNAPPY)).toBe(true);
    expect(Object.isFrozen(SPRING_ELASTIC)).toBe(true);
    expect(Object.isFrozen(SPRING_FLUID)).toBe(true);
    expect(Object.isFrozen(SPRING_DISMISS)).toBe(true);
    expect(Object.isFrozen(TIMING_MICRO)).toBe(true);
    expect(Object.isFrozen(TIMING_REDUCED)).toBe(true);
  });

  it('configure TIMING_MICRO sur 160 ms avec la courbe Material/Apple (0.2, 0, 0, 1)', () => {
    expect(TIMING_MICRO.duration).toBe(160);
    expect(TIMING_MICRO.easing).toBeDefined();
    expect((TIMING_MICRO.easing as unknown as { __curve?: number[] }).__curve).toEqual([
      0.2, 0, 0, 1,
    ]);
    expect(TIMING_REDUCED.duration).toBeLessThanOrEqual(REDUCED_MOTION_MAX_DURATION_MS);
    expect((TIMING_REDUCED.easing as unknown as { __curve?: number[] }).__curve).toEqual([
      0.2, 0, 0, 1,
    ]);
  });

  it('respecte reduceMotion dans resolveMotionDuration', () => {
    expect(resolveMotionDuration(240, false)).toBe(240);
    expect(resolveMotionDuration(-10, false)).toBe(0);
    expect(resolveMotionDuration(240, true)).toBe(0);
    expect(resolveMotionDuration(240, true, 90)).toBe(90);
    expect(resolveMotionDuration(240, true, 500)).toBe(REDUCED_MOTION_MAX_DURATION_MS);
    expect(resolveMotionDuration(240, true, -5)).toBe(0);
  });
});
