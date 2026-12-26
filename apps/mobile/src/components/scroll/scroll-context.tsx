import { usePathname, useSegments } from 'expo-router';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef } from 'react';
import {
  useSharedValue,
  type SharedValue,
  useAnimatedScrollHandler,
} from 'react-native-reanimated';

import {
  SCROLL_CHROME_THRESHOLDS,
  resolveBottomChromeMode,
} from '@/components/navigation/bottom-chrome-policy';

type AnimatedScrollHandler = ReturnType<typeof useAnimatedScrollHandler>;

interface ScrollContextType {
  scrollY: SharedValue<number>;
  lastScrollY: SharedValue<number>;
  downAccum: SharedValue<number>;
  upAccum: SharedValue<number>;
  isScrollingDown: SharedValue<boolean>;
  isDragging: SharedValue<boolean>;
  hasTriggeredCompact: SharedValue<boolean>;
  onScrollHandler: AnimatedScrollHandler;
  forceExpandTabBar: () => void;
  resetScroll: () => void;
}

const ScrollContext = createContext<ScrollContextType | null>(null);

const TOP_RESTORE_Y = SCROLL_CHROME_THRESHOLDS.topRestoreY;
const COLLAPSE_MIN_Y = SCROLL_CHROME_THRESHOLDS.collapseMinY;
const DOWN_ACCUM_THRESHOLD = SCROLL_CHROME_THRESHOLDS.downAccumThreshold;
const UP_ACCUM_THRESHOLD = SCROLL_CHROME_THRESHOLDS.upAccumThreshold;

export function applyScrollYWorklet(
  currentY: number,
  scrollY: SharedValue<number>,
  lastScrollY: SharedValue<number>,
  downAccum: SharedValue<number>,
  upAccum: SharedValue<number>,
  isScrollingDown: SharedValue<boolean>,
  hasTriggeredCompact: SharedValue<boolean>
) {
  'worklet';
  const diff = currentY - lastScrollY.value;
  scrollY.value = currentY;

  if (currentY <= TOP_RESTORE_Y) {
    isScrollingDown.value = false;
    hasTriggeredCompact.value = false;
    downAccum.value = 0;
    upAccum.value = 0;
  } else if (diff > 0) {
    downAccum.value += diff;
    upAccum.value = 0;
    if (currentY > COLLAPSE_MIN_Y && downAccum.value >= DOWN_ACCUM_THRESHOLD) {
      isScrollingDown.value = true;
      hasTriggeredCompact.value = true;
    }
  } else if (diff < 0) {
    upAccum.value += -diff;
    downAccum.value = 0;
    if (upAccum.value >= UP_ACCUM_THRESHOLD) {
      isScrollingDown.value = false;
      hasTriggeredCompact.value = false;
    }
  }

  lastScrollY.value = currentY;
}

export function ScrollProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const segments = useSegments();
  const chromeMode = resolveBottomChromeMode(segments);
  const tracksTabBarScroll =
    chromeMode === 'tabs-morph' || chromeMode === 'profile-dock' || chromeMode === 'reply-capsule';
  const prevTrackedPathRef = useRef<string | null>(null);
  const scrollY = useSharedValue(0);
  const isScrollingDown = useSharedValue(false);
  const isDragging = useSharedValue(false);
  const hasTriggeredCompact = useSharedValue(false);
  const lastScrollY = useSharedValue(0);
  const downAccum = useSharedValue(0);
  const upAccum = useSharedValue(0);

  const onScrollHandler = useAnimatedScrollHandler({
    onBeginDrag: () => {
      'worklet';
      isDragging.value = true;
    },
    onScroll: (event) => {
      'worklet';
      applyScrollYWorklet(
        event.contentOffset.y,
        scrollY,
        lastScrollY,
        downAccum,
        upAccum,
        isScrollingDown,
        hasTriggeredCompact
      );
    },
    onEndDrag: () => {
      'worklet';
      isDragging.value = false;
    },
    onMomentumEnd: () => {
      'worklet';
      isDragging.value = false;
      if (scrollY.value <= TOP_RESTORE_Y) {
        isScrollingDown.value = false;
        hasTriggeredCompact.value = false;
        downAccum.value = 0;
        upAccum.value = 0;
      }
    },
  });

  const forceExpandTabBar = useCallback(() => {
    'worklet';
    isScrollingDown.value = false;
    hasTriggeredCompact.value = false;
    isDragging.value = false;
    downAccum.value = 0;
    upAccum.value = 0;
  }, [isScrollingDown, hasTriggeredCompact, isDragging, downAccum, upAccum]);

  const resetScroll = useCallback(() => {
    scrollY.value = 0;
    lastScrollY.value = 0;
    downAccum.value = 0;
    upAccum.value = 0;
    isScrollingDown.value = false;
    hasTriggeredCompact.value = false;
    isDragging.value = false;
  }, [scrollY, lastScrollY, downAccum, upAccum, isScrollingDown, hasTriggeredCompact, isDragging]);

  // Réinitialise l'état de scroll lors d'un changement d'onglet ou à l'ouverture
  // d'un profil tiers, mais JAMAIS lors de l'ouverture de la modale `/compose`.
  useEffect(() => {
    if (!tracksTabBarScroll) return;
    if (prevTrackedPathRef.current !== null && prevTrackedPathRef.current !== pathname) {
      resetScroll();
    }
    prevTrackedPathRef.current = pathname;
  }, [tracksTabBarScroll, pathname, resetScroll]);

  const value = useMemo<ScrollContextType>(
    () => ({
      scrollY,
      lastScrollY,
      downAccum,
      upAccum,
      isScrollingDown,
      isDragging,
      hasTriggeredCompact,
      onScrollHandler,
      forceExpandTabBar,
      resetScroll,
    }),
    [
      scrollY,
      lastScrollY,
      downAccum,
      upAccum,
      isScrollingDown,
      isDragging,
      hasTriggeredCompact,
      onScrollHandler,
      forceExpandTabBar,
      resetScroll,
    ]
  );

  return <ScrollContext.Provider value={value}>{children}</ScrollContext.Provider>;
}

export function useScrollCoordination() {
  // ⚠️ Rules of Hooks : tous les hooks DOIVENT être appelés avant tout
  // retour conditionnel.
  const ctx = useContext(ScrollContext);
  const dummyY = useSharedValue(0);
  const dummyLastY = useSharedValue(0);
  const dummyDownAccum = useSharedValue(0);
  const dummyUpAccum = useSharedValue(0);
  const dummyDown = useSharedValue(false);
  const dummyDrag = useSharedValue(false);
  const dummyCompact = useSharedValue(false);
  const dummyHandler = useAnimatedScrollHandler({});
  if (!ctx) {
    return {
      scrollY: dummyY,
      lastScrollY: dummyLastY,
      downAccum: dummyDownAccum,
      upAccum: dummyUpAccum,
      isScrollingDown: dummyDown,
      isDragging: dummyDrag,
      hasTriggeredCompact: dummyCompact,
      onScrollHandler: dummyHandler,
      forceExpandTabBar: () => {},
      resetScroll: () => {},
    };
  }
  return ctx;
}
