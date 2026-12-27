// =====================================================================
// ⌨️ keyboard.tsx — Adaptateur clavier natif (iOS / Android)
// =====================================================================
// Délègue à `react-native-keyboard-controller` sur iOS et Android pour
// un suivi clavier image par image à 120 Hz (y compris Android 15+
// Edge-to-Edge). Repli sûr vers `Fragment`/`View`/`ScrollView` si le
// module natif est absent (Expo Go, tests Vitest).
// Jumeau Web : `keyboard.web.tsx` (zéro import natif sur Expo Web).
// =====================================================================

import {
  forwardRef,
  Fragment,
  type ComponentRef,
  type ComponentType,
  type PropsWithChildren,
  type ReactNode,
  type Ref,
} from 'react';
import {
  KeyboardAvoidingView,
  NativeModules,
  Platform,
  ScrollView,
  TurboModuleRegistry,
  View,
  type KeyboardAvoidingViewProps,
  type ScrollViewProps,
  type ViewProps,
} from 'react-native';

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

type ViewRef = ComponentRef<typeof View>;
type ScrollViewRef = ComponentRef<typeof ScrollView>;

interface KeyboardControllerModule {
  KeyboardProvider?: ComponentType<NativeKeyboardProviderProps>;
  KeyboardStickyView?: ComponentType<NativeKeyboardStickyViewProps & { ref?: Ref<ViewRef> }>;
  KeyboardAvoidingView?: ComponentType<NativeKeyboardAvoidingViewProps & { ref?: Ref<ViewRef> }>;
  KeyboardToolbar?: ComponentType<Record<string, unknown>>;
  KeyboardAwareScrollView?: ComponentType<
    NativeKeyboardAwareScrollViewProps & { ref?: Ref<ScrollViewRef> }
  >;
}

let cachedModule: KeyboardControllerModule | null | undefined;

function hasNativeKeyboardModule(): boolean {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return false;
  try {
    if (typeof TurboModuleRegistry?.get === 'function') {
      if (TurboModuleRegistry.get('KeyboardController')) return true;
    }
    return Boolean(NativeModules?.KeyboardController);
  } catch {
    return false;
  }
}

function getKeyboardController(): KeyboardControllerModule | null {
  if (cachedModule !== undefined) return cachedModule;
  if (!hasNativeKeyboardModule()) {
    cachedModule = null;
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cachedModule = require('react-native-keyboard-controller') as KeyboardControllerModule;
  } catch {
    cachedModule = null;
  }
  return cachedModule;
}

export function NativeKeyboardProvider({
  children,
  enabled = true,
  statusBarTranslucent,
  navigationBarTranslucent,
  preload,
}: NativeKeyboardProviderProps) {
  const mod = getKeyboardController();
  const Provider = mod?.KeyboardProvider;
  if (!Provider) {
    return <Fragment>{children}</Fragment>;
  }
  return (
    <Provider
      enabled={enabled}
      statusBarTranslucent={statusBarTranslucent}
      navigationBarTranslucent={navigationBarTranslucent}
      preload={preload}
    >
      {children}
    </Provider>
  );
}

export const NativeKeyboardStickyView = forwardRef<ViewRef, NativeKeyboardStickyViewProps>(
  function NativeKeyboardStickyView({ offset, enabled = true, children, ...rest }, ref) {
    const mod = getKeyboardController();
    const Sticky = mod?.KeyboardStickyView;
    if (!Sticky) {
      return (
        <View ref={ref} {...rest}>
          {children}
        </View>
      );
    }
    return (
      <Sticky ref={ref} offset={offset} enabled={enabled} {...rest}>
        {children}
      </Sticky>
    );
  }
);

export function NativeKeyboardToolbar({
  content,
  doneText,
  showArrows = false,
  enabled = true,
  offset,
  children,
  style,
  ...rest
}: NativeKeyboardToolbarProps) {
  const mod = getKeyboardController();
  const Toolbar = mod?.KeyboardToolbar;
  if (!Toolbar) {
    if (!children && !content) return null;
    return (
      <View style={style} {...rest}>
        {children ?? content}
      </View>
    );
  }
  return (
    <Toolbar
      enabled={enabled}
      offset={offset}
      showArrows={showArrows}
      doneText={doneText}
      content={content}
    >
      {children}
    </Toolbar>
  );
}

export const NativeKeyboardAvoidingView = forwardRef<ViewRef, NativeKeyboardAvoidingViewProps>(
  function NativeKeyboardAvoidingView(
    {
      behavior = 'padding',
      keyboardVerticalOffset = 0,
      automaticOffset,
      enabled = true,
      children,
      style,
      ...rest
    },
    ref
  ) {
    const mod = getKeyboardController();
    const Avoiding = mod?.KeyboardAvoidingView;
    if (Avoiding) {
      return (
        <Avoiding
          ref={ref}
          behavior={behavior}
          keyboardVerticalOffset={keyboardVerticalOffset}
          automaticOffset={automaticOffset}
          enabled={enabled}
          style={style}
          {...rest}
        >
          {children}
        </Avoiding>
      );
    }
    const rnBehavior: KeyboardAvoidingViewProps['behavior'] =
      behavior === 'translate-with-padding' ? 'padding' : behavior;
    return (
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? rnBehavior : 'height'}
        keyboardVerticalOffset={keyboardVerticalOffset}
        enabled={enabled}
        style={style}
        {...rest}
      >
        {children}
      </KeyboardAvoidingView>
    );
  }
);

export const NativeKeyboardAwareScrollView = forwardRef<
  ScrollViewRef,
  NativeKeyboardAwareScrollViewProps
>(function NativeKeyboardAwareScrollView(
  {
    bottomOffset,
    disableScrollOnKeyboardHide,
    enabled = true,
    extraKeyboardSpace,
    mode,
    children,
    ...rest
  },
  ref
) {
  const mod = getKeyboardController();
  const AwareScroll = mod?.KeyboardAwareScrollView;
  if (!AwareScroll) {
    return (
      <ScrollView ref={ref} {...rest}>
        {children}
      </ScrollView>
    );
  }
  return (
    <AwareScroll
      ref={ref}
      bottomOffset={bottomOffset}
      disableScrollOnKeyboardHide={disableScrollOnKeyboardHide}
      enabled={enabled}
      extraKeyboardSpace={extraKeyboardSpace}
      mode={mode}
      {...rest}
    >
      {children}
    </AwareScroll>
  );
});
