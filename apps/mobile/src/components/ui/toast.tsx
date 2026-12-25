// =====================================================================
// 🍞 ToastProvider — toast global mobile (visuel : NativeToast partagé)
// =====================================================================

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
import { Animated, StyleSheet, View } from 'react-native';

import { NativeToast, type NativeToastKind } from '@qoe/ui/native';
import { useReduceMotion } from '@/hooks/use-user-settings';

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

export function ToastProvider({ children }: { children: ReactNode }) {
  const reduceMotion = useReduceMotion();
  const [toast, setToast] = useState<ToastState | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fadeDuration = reduceMotion ? 0 : 150;

  const dismiss = useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = null;
    Animated.timing(opacity, {
      toValue: 0,
      duration: fadeDuration,
      useNativeDriver: true,
    }).start(() => setToast(null));
  }, [opacity, fadeDuration]);

  const show = useCallback(
    (content: string | ReactElement, kind: ToastKind = 'info') => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
      setToast({ id: nextId++, content, kind });
      Animated.timing(opacity, {
        toValue: 1,
        duration: fadeDuration,
        useNativeDriver: true,
      }).start();
      hideTimer.current = setTimeout(dismiss, 4000);
    },
    [opacity, dismiss, fadeDuration]
  );

  useEffect(() => {
    globalShow = show;
    globalDismiss = dismiss;
    return () => {
      globalShow = () => {};
      globalDismiss = () => {};
    };
  }, [show, dismiss]);

  const api = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {toast ? (
        <Animated.View pointerEvents="box-none" style={[styles.wrap, { opacity }]}>
          <View>
            <NativeToast content={toast.content} kind={toast.kind} />
          </View>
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
    bottom: 40,
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 999,
  },
});
