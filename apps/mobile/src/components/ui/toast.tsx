// =====================================================================
// 🍞 ToastProvider — Capsule Liquid Glass haute (zéro collision Tab Bar)
// =====================================================================
// Positionnée en haut sous la barre d'état (`top: insets.top + 8`),
// rendue dans une capsule `NativeGlassSurface tier="chrome"`, 100 %
// Lucide, swipe-up pour fermer (RNGH 2 + Reanimated 4), 0 hex brut,
// respect complet de `useReduceMotion()`.
// =====================================================================

import { CheckCircle2, CircleAlert, Info, TriangleAlert } from 'lucide-react-native';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import {
  NATIVE_RADII,
  NativeGlassSurface,
  NativeText,
  useNativeTheme,
  type NativeToastKind,
} from '@qoe/ui/native';

import { useReduceMotion } from '@/hooks/use-user-settings';
import { playHaptic } from '@/lib/haptics';
import { resolveMotionDuration, SPRING_SNAPPY, TIMING_MICRO } from '@/lib/motion';

type ToastKind = NativeToastKind;

interface ToastState {
  id: number;
  content: string | ReactElement;
  kind: ToastKind;
}

interface ToastApi {
  show: (content: string | ReactElement, kind?: ToastKind) => void;
  dismiss: () => void;
}

const ToastContext = createContext<ToastApi>({ show: () => {}, dismiss: () => {} });
ToastContext.displayName = 'ToastContext';

const AUTO_DISMISS_MS = 4000;
const HIDDEN_Y = -96;
const SWIPE_DISMISS_Y = -24;
const SWIPE_DISMISS_VELOCITY = -400;

let nextId = 0;
let globalShow: ToastApi['show'] = () => {};
let globalDismiss: ToastApi['dismiss'] = () => {};

/** API impérative globale (hors React). */
export const Toast = {
  show(content: string | ReactElement, kind: ToastKind = 'info') {
    globalShow(content, kind);
  },
  dismiss() {
    globalDismiss();
  },
};

function ToastKindIcon({ kind }: { kind: ToastKind }) {
  const { palette } = useNativeTheme();
  switch (kind) {
    case 'success':
      return <CheckCircle2 size={18} color={palette.success} strokeWidth={2.1} />;
    case 'error':
      return <CircleAlert size={18} color={palette.destructive} strokeWidth={2.1} />;
    case 'warning':
      return <TriangleAlert size={18} color={palette.warning} strokeWidth={2.1} />;
    default:
      return <Info size={18} color={palette.primary} strokeWidth={2.1} />;
  }
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const { scheme } = useNativeTheme();
  const reduceMotion = useReduceMotion();
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<ToastState | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const opacity = useSharedValue(0);
  const translateY = useSharedValue(HIDDEN_Y);

  const clearTimer = useCallback(() => {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  }, []);

  const clearToastState = useCallback(() => {
    setToast(null);
  }, []);

  const dismiss = useCallback(() => {
    clearTimer();
    const duration = resolveMotionDuration(160, reduceMotion, 0);
    if (reduceMotion) {
      opacity.value = withTiming(0, { duration }, (finished) => {
        if (finished) scheduleOnRN(clearToastState);
      });
      return;
    }
    translateY.value = withTiming(HIDDEN_Y, { ...TIMING_MICRO, duration });
    opacity.value = withTiming(0, { ...TIMING_MICRO, duration }, (finished) => {
      if (finished) scheduleOnRN(clearToastState);
    });
  }, [clearTimer, clearToastState, opacity, translateY, reduceMotion]);

  const scheduleAutoDismiss = useCallback(() => {
    clearTimer();
    hideTimer.current = setTimeout(dismiss, AUTO_DISMISS_MS);
  }, [clearTimer, dismiss]);

  const dismissBySwipe = useCallback(() => {
    playHaptic('Light');
    dismiss();
  }, [dismiss]);

  const show = useCallback(
    (content: string | ReactElement, kind: ToastKind = 'info') => {
      clearTimer();
      setToast({ id: nextId++, content, kind });
      if (reduceMotion) {
        translateY.value = 0;
        opacity.value = withTiming(1, { duration: resolveMotionDuration(100, true, 0) });
      } else {
        translateY.value = HIDDEN_Y;
        opacity.value = withTiming(1, TIMING_MICRO);
        translateY.value = withSpring(0, SPRING_SNAPPY);
      }
      scheduleAutoDismiss();
    },
    [clearTimer, opacity, translateY, reduceMotion, scheduleAutoDismiss]
  );

  useEffect(() => {
    globalShow = show;
    globalDismiss = dismiss;
    return () => {
      clearTimer();
      globalShow = () => {};
      globalDismiss = () => {};
    };
  }, [show, dismiss, clearTimer]);

  const swipeUpGesture = Gesture.Pan()
    .activeOffsetY([-6, 6])
    .onBegin(() => {
      scheduleOnRN(clearTimer);
    })
    .onUpdate((event) => {
      if (event.translationY < 0) {
        translateY.value = event.translationY;
      } else {
        // Légère résistance vers le bas.
        translateY.value = event.translationY * 0.15;
      }
    })
    .onEnd((event) => {
      if (event.translationY < SWIPE_DISMISS_Y || event.velocityY < SWIPE_DISMISS_VELOCITY) {
        scheduleOnRN(dismissBySwipe);
        return;
      }
      translateY.value = reduceMotion
        ? withTiming(0, { duration: 0 })
        : withSpring(0, SPRING_SNAPPY);
      scheduleOnRN(scheduleAutoDismiss);
    });

  const animatedWrapStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  const api = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {toast ? (
        <Animated.View
          pointerEvents="box-none"
          style={[styles.wrap, { top: insets.top + 8 }, animatedWrapStyle]}
        >
          <GestureDetector gesture={swipeUpGesture}>
            <View
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              style={styles.capsuleHolder}
            >
              <NativeGlassSurface
                tier="chrome"
                borderRadius={NATIVE_RADII.pill}
                colorScheme={scheme}
                style={styles.capsule}
              >
                <View style={styles.iconSlot}>
                  <ToastKindIcon kind={toast.kind} />
                </View>
                <View style={styles.textSlot}>
                  {typeof toast.content === 'string' ? (
                    <NativeText variant="footnoteStrong" numberOfLines={3}>
                      {toast.content}
                    </NativeText>
                  ) : (
                    toast.content
                  )}
                </View>
              </NativeGlassSurface>
            </View>
          </GestureDetector>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 999,
  },
  capsuleHolder: {
    maxWidth: 460,
  },
  capsule: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 11,
    paddingHorizontal: 16,
  },
  iconSlot: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textSlot: {
    flexShrink: 1,
    minWidth: 0,
  },
});
