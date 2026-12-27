// =====================================================================
// ⌨️ keyboard.web.tsx — Adaptateur clavier Web (zéro module natif)
// =====================================================================
// Repli propre sans aucun import de `react-native-keyboard-controller`
// pour garantir le bon fonctionnement d'Expo Web et de `expo export`.
// =====================================================================

import {
  forwardRef,
  Fragment,
  type ComponentRef,
  type PropsWithChildren,
  type ReactNode,
} from 'react';
import { ScrollView, View, type ScrollViewProps, type ViewProps } from 'react-native';

export type NativeKeyboardProviderProps = PropsWithChildren<{
  enabled?: boolean;
  statusBarTranslucent?: boolean;
  navigationBarTranslucent?: boolean;
  preload?: boolean;
}>;

export type NativeKeyboardStickyViewProps = ViewProps & {
  offset?: {
    closed?: number;
    opened?: number;
  };
  enabled?: boolean;
  children?: ReactNode;
};

export type NativeKeyboardToolbarProps = ViewProps & {
  content?: ReactNode;
  doneText?: string;
  showArrows?: boolean;
  enabled?: boolean;
  offset?: {
    closed?: number;
    opened?: number;
  };
  children?: ReactNode;
};

export type NativeKeyboardAwareScrollViewProps = ScrollViewProps & {
  bottomOffset?: number;
  disableScrollOnKeyboardHide?: boolean;
  enabled?: boolean;
  extraKeyboardSpace?: number;
  mode?: 'default' | 'scroll';
  children?: ReactNode;
};

export type NativeKeyboardAvoidingViewProps = ViewProps & {
  behavior?: 'height' | 'position' | 'padding' | 'translate-with-padding';
  keyboardVerticalOffset?: number;
  automaticOffset?: boolean;
  enabled?: boolean;
  children?: ReactNode;
};

export function NativeKeyboardProvider({ children }: NativeKeyboardProviderProps) {
  return <Fragment>{children}</Fragment>;
}

export const NativeKeyboardStickyView = forwardRef<
  ComponentRef<typeof View>,
  NativeKeyboardStickyViewProps
>(function NativeKeyboardStickyView(
  { offset: _offset, enabled: _enabled, children, ...rest },
  ref
) {
  void _offset;
  void _enabled;
  return (
    <View ref={ref} {...rest}>
      {children}
    </View>
  );
});

export function NativeKeyboardToolbar({
  content,
  doneText: _doneText,
  showArrows: _showArrows,
  enabled: _enabled,
  offset: _offset,
  children,
  style,
  ...rest
}: NativeKeyboardToolbarProps) {
  void _doneText;
  void _showArrows;
  void _enabled;
  void _offset;
  if (!children && !content) return null;
  return (
    <View style={style} {...rest}>
      {children ?? content}
    </View>
  );
}

export const NativeKeyboardAvoidingView = forwardRef<
  ComponentRef<typeof View>,
  NativeKeyboardAvoidingViewProps
>(function NativeKeyboardAvoidingView(
  {
    behavior: _behavior,
    keyboardVerticalOffset: _keyboardVerticalOffset,
    automaticOffset: _automaticOffset,
    enabled: _enabled,
    children,
    ...rest
  },
  ref
) {
  void _behavior;
  void _keyboardVerticalOffset;
  void _automaticOffset;
  void _enabled;
  return (
    <View ref={ref} {...rest}>
      {children}
    </View>
  );
});

export const NativeKeyboardAwareScrollView = forwardRef<
  ComponentRef<typeof ScrollView>,
  NativeKeyboardAwareScrollViewProps
>(function NativeKeyboardAwareScrollView(
  {
    bottomOffset: _bottomOffset,
    disableScrollOnKeyboardHide: _disableScrollOnKeyboardHide,
    enabled: _enabled,
    extraKeyboardSpace: _extraKeyboardSpace,
    mode: _mode,
    children,
    ...rest
  },
  ref
) {
  void _bottomOffset;
  void _disableScrollOnKeyboardHide;
  void _enabled;
  void _extraKeyboardSpace;
  void _mode;
  return (
    <ScrollView ref={ref} {...rest}>
      {children}
    </ScrollView>
  );
});
