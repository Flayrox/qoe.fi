// ═══════════════════════════════════════════════════════════════════
// 🫥 @qoe/ui/native — états & retours
// ═══════════════════════════════════════════════════════════════════
// EmptyState, ErrorBanner/ErrorState, LoadingState, Spinner, Badge,
// UnreadDot, InlineMessage, ToastCard et squelettes de chargement.
// Tous les écrans mobiles consomment ces composants.
// ═══════════════════════════════════════════════════════════════════

import { useEffect, useRef, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  StyleSheet,
  View,
  type DimensionValue,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { NativeButton } from './Button';
import { NativeText } from './Text';
import { useNativeTheme } from './theme';
import { NATIVE_RADII, NATIVE_SPACING } from './tokens';

// ─── EmptyState ──────────────────────────────────────────────────────

export interface NativeEmptyStateProps {
  icon?: ReactNode;
  title?: string;
  message?: string;
  action?: {
    label: string;
    onPress: () => void;
    icon?: ReactNode;
    loading?: boolean;
    variant?: 'primary' | 'secondary' | 'outline';
  };
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
  messageStyle?: StyleProp<TextStyle>;
  testID?: string;
}

export function NativeEmptyState({
  icon,
  title,
  message,
  action,
  compact = false,
  style,
  messageStyle,
  testID,
}: NativeEmptyStateProps) {
  const { palette } = useNativeTheme();
  return (
    <View style={[styles.emptyWrap, compact ? styles.emptyCompact : null, style]} testID={testID}>
      {icon ? (
        <View
          style={[
            styles.emptyIcon,
            { backgroundColor: palette.primarySoft, borderColor: palette.border },
          ]}
        >
          {icon}
        </View>
      ) : null}
      {title ? (
        <NativeText variant="heading" align="center">
          {title}
        </NativeText>
      ) : null}
      {message ? (
        <NativeText
          variant="footnote"
          tone="secondary"
          align="center"
          style={[styles.emptyMessage, messageStyle]}
        >
          {message}
        </NativeText>
      ) : null}
      {action ? (
        <NativeButton
          label={action.label}
          onPress={action.onPress}
          variant={action.variant ?? 'secondary'}
          size="md"
          loading={action.loading}
          icon={action.icon}
          style={styles.emptyAction}
        />
      ) : null}
    </View>
  );
}

// ─── Erreurs ─────────────────────────────────────────────────────────

export interface NativeErrorBannerProps {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  variant?: 'banner' | 'inline';
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function NativeErrorBanner({
  message,
  onRetry,
  retryLabel = 'Réessayer',
  variant = 'banner',
  style,
  testID,
}: NativeErrorBannerProps) {
  const { palette } = useNativeTheme();
  const inline = variant === 'inline';
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      testID={testID}
      style={[
        styles.errorCard,
        inline ? styles.errorInline : null,
        {
          backgroundColor: inline ? 'transparent' : palette.card,
          borderColor: palette.destructive,
        },
        style,
      ]}
    >
      <View
        style={[
          styles.errorIconWrap,
          { backgroundColor: inline ? 'transparent' : palette.backgroundElement },
        ]}
      >
        <NativeText variant="footnoteStrong" tone="danger">
          !
        </NativeText>
      </View>
      <NativeText variant="footnote" style={styles.errorMessage}>
        {message}
      </NativeText>
      {onRetry ? (
        <NativeButton
          label={retryLabel}
          onPress={onRetry}
          variant="outline"
          size="sm"
          style={{ borderColor: palette.destructive }}
          textStyle={{ color: palette.destructive }}
        />
      ) : null}
    </View>
  );
}

export function NativeErrorState(props: NativeErrorBannerProps) {
  return <NativeErrorBanner {...props} style={[styles.errorState, props.style]} />;
}

// ─── Chargement ──────────────────────────────────────────────────────

export interface NativeLoadingStateProps {
  label?: string;
  inline?: boolean;
  size?: 'small' | 'large';
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function NativeLoadingState({
  label,
  inline = false,
  size = 'small',
  style,
  testID,
}: NativeLoadingStateProps) {
  const { palette } = useNativeTheme();
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      testID={testID}
      style={[inline ? styles.loadingInline : styles.loadingWrap, style]}
    >
      <ActivityIndicator size={size} color={palette.primary} />
      {label ? (
        <NativeText variant="footnote" tone="secondary">
          {label}
        </NativeText>
      ) : null}
    </View>
  );
}

export function NativeSpinner({
  size = 'small',
  color,
  style,
}: {
  size?: 'small' | 'large';
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { palette } = useNativeTheme();
  return (
    <View style={style} accessibilityRole="progressbar">
      <ActivityIndicator size={size} color={color ?? palette.primary} />
    </View>
  );
}

// ─── Badge / pastille ────────────────────────────────────────────────

export type NativeBadgeTone =
  'neutral' | 'brand' | 'success' | 'danger' | 'warning' | 'info' | 'outline';

export interface NativeBadgeProps {
  label: string | number;
  tone?: NativeBadgeTone;
  size?: 'sm' | 'md';
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  testID?: string;
}

export function getBadgeColors(
  tone: NativeBadgeTone,
  palette: ReturnType<typeof useNativeTheme>['palette']
) {
  switch (tone) {
    case 'brand':
      return { backgroundColor: palette.primary, textColor: palette.onPrimary };
    case 'success':
      return { backgroundColor: palette.success, textColor: palette.onSuccess };
    case 'danger':
      return { backgroundColor: palette.destructive, textColor: palette.onDestructive };
    case 'warning':
      return { backgroundColor: palette.warning, textColor: palette.onWarning };
    case 'info':
      return { backgroundColor: palette.info, textColor: palette.onInfo };
    case 'outline':
      return { backgroundColor: 'transparent', textColor: palette.textSecondary };
    default:
      return { backgroundColor: palette.backgroundElement, textColor: palette.textSecondary };
  }
}

export function NativeBadge({
  label,
  tone = 'neutral',
  size = 'sm',
  icon,
  style,
  textStyle,
  testID,
}: NativeBadgeProps) {
  const { palette } = useNativeTheme();
  const colors = getBadgeColors(tone, palette);
  const outlined = tone === 'outline' || tone === 'neutral';
  return (
    <View
      testID={testID}
      style={[
        styles.badge,
        size === 'md' ? styles.badgeMd : styles.badgeSm,
        {
          backgroundColor: colors.backgroundColor,
          borderWidth: outlined ? StyleSheet.hairlineWidth : 0,
          borderColor: tone === 'outline' ? palette.borderStrong : palette.border,
        },
        style,
      ]}
    >
      {icon}
      <NativeText
        variant={size === 'md' ? 'caption' : 'micro'}
        scale={false}
        style={[
          { color: colors.textColor },
          size === 'sm' ? { fontSize: 11, lineHeight: 14 } : null,
          textStyle,
        ]}
      >
        {label}
      </NativeText>
    </View>
  );
}

export function NativeUnreadDot({
  size = 8,
  style,
}: {
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { palette } = useNativeTheme();
  return (
    <View
      style={[
        { width: size, height: size, borderRadius: size / 2, backgroundColor: palette.primary },
        style,
      ]}
    />
  );
}

// ─── Message inline (succès / erreur / info) ─────────────────────────

export function NativeInlineMessage({
  message,
  tone = 'info',
  style,
}: {
  message: string;
  tone?: 'info' | 'success' | 'danger';
  style?: StyleProp<TextStyle>;
}) {
  return (
    <NativeText
      variant="footnote"
      tone={tone === 'danger' ? 'danger' : tone === 'success' ? 'success' : 'secondary'}
      style={style}
    >
      {message}
    </NativeText>
  );
}

// ─── Toast (visuel partagé) ──────────────────────────────────────────

export type NativeToastKind = 'info' | 'success' | 'warning' | 'error';

export function NativeToast({
  content,
  kind = 'info',
  style,
}: {
  content: string | ReactNode;
  kind?: NativeToastKind;
  style?: StyleProp<ViewStyle>;
}) {
  const { palette } = useNativeTheme();
  const accent =
    kind === 'success'
      ? palette.success
      : kind === 'error'
        ? palette.destructive
        : kind === 'warning'
          ? palette.warning
          : palette.textSecondary;
  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.toast,
        { backgroundColor: palette.text, borderLeftColor: accent, shadowColor: palette.shadow },
        style,
      ]}
    >
      {typeof content === 'string' ? (
        <NativeText
          variant="footnoteStrong"
          tone="inherit"
          color={palette.background}
          numberOfLines={3}
        >
          {content}
        </NativeText>
      ) : (
        content
      )}
    </View>
  );
}

// ─── Squelettes ──────────────────────────────────────────────────────

function SkeletonBlock({
  width,
  height = 8,
  radius = NATIVE_RADII.xs,
  style,
}: {
  width: DimensionValue;
  height?: DimensionValue;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { palette, reduceMotion } = useNativeTheme();
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (reduceMotion) {
      opacity.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.45,
          duration: 850,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 850,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [opacity, reduceMotion]);

  return (
    <Animated.View
      style={[
        { width, height, borderRadius: radius, backgroundColor: palette.skeleton, opacity },
        style,
      ]}
    />
  );
}

export function NativeSkeleton({
  width,
  height = 8,
  radius = NATIVE_RADII.xs,
  style,
}: {
  width: DimensionValue;
  height?: DimensionValue;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return <SkeletonBlock width={width} height={height} radius={radius} style={style} />;
}

export function SkeletonText({
  width,
  style,
}: {
  width: DimensionValue;
  style?: StyleProp<ViewStyle>;
}) {
  return <SkeletonBlock width={width} height={12} style={[{ marginVertical: 3 }, style]} />;
}

export function SkeletonCircle({
  size = 44,
  style,
}: {
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return <SkeletonBlock width={size} height={size} radius={size / 2} style={style} />;
}

export function SkeletonPill({
  size = 20,
  style,
}: {
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return <SkeletonBlock width={size * 1.618} height={size} radius={size / 2} style={style} />;
}

export function PostLoadingPlaceholder({ style }: { style?: StyleProp<ViewStyle> }) {
  const { palette } = useNativeTheme();
  return (
    <View style={[styles.postPlaceholder, style]}>
      <SkeletonCircle size={42} style={{ marginRight: 10 }} />
      <View style={{ flex: 1 }}>
        <SkeletonBlock width={100} height={8} style={{ marginBottom: 10 }} />
        <SkeletonBlock width="95%" height={8} style={{ marginBottom: 8 }} />
        <SkeletonBlock width="95%" height={8} style={{ marginBottom: 8 }} />
        <SkeletonBlock width="80%" height={8} style={{ marginBottom: 12 }} />
        <View style={[styles.postPlaceholderCtrls, { borderColor: palette.border }]}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={styles.postPlaceholderCtrl}>
              <SkeletonPill size={18} />
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

export function PostFeedLoadingPlaceholder({ count = 6 }: { count?: number }) {
  return (
    <View>
      {Array.from({ length: count }).map((_, i) => (
        <PostLoadingPlaceholder key={i} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  emptyWrap: {
    width: '100%',
    alignItems: 'center',
    paddingVertical: 48,
    paddingHorizontal: NATIVE_SPACING.xl,
    gap: NATIVE_SPACING.sm,
  },
  emptyCompact: {
    paddingVertical: NATIVE_SPACING.lg,
  },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: NATIVE_SPACING.sm,
  },
  emptyMessage: {
    maxWidth: 320,
    fontSize: 16,
    lineHeight: 22,
  },
  emptyAction: {
    marginTop: NATIVE_SPACING.sm,
    alignSelf: 'center',
  },
  errorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.sm,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: NATIVE_RADII.md,
    borderWidth: 1,
  },
  errorInline: {
    borderWidth: 0,
    paddingHorizontal: 0,
  },
  errorState: {
    marginHorizontal: NATIVE_SPACING.md,
    marginVertical: NATIVE_SPACING.md,
  },
  errorIconWrap: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorMessage: {
    flex: 1,
    minWidth: 0,
  },
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: NATIVE_SPACING.sm,
    padding: NATIVE_SPACING.lg,
  },
  loadingInline: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: NATIVE_SPACING.sm,
    paddingVertical: NATIVE_SPACING.sm,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    borderRadius: NATIVE_RADII.pill,
  },
  badgeSm: {
    minHeight: 20,
    minWidth: 20,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  badgeMd: {
    minHeight: 26,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  toast: {
    maxWidth: 480,
    borderRadius: NATIVE_RADII.lg,
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderLeftWidth: 4,
    flexDirection: 'row',
    alignItems: 'center',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  postPlaceholder: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 14,
  },
  postPlaceholderCtrls: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    opacity: 0.6,
  },
  postPlaceholderCtrl: {
    flex: 1,
    alignItems: 'flex-start',
  },
});
