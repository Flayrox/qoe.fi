// ═══════════════════════════════════════════════════════════════════
// 📰 NativeFeedRow — rangée bord-à-bord hairline pour flux & fils
// ═══════════════════════════════════════════════════════════════════
// Densité X sur surface opaque (`#ffffff` / `#000000` OLED) :
// - Padding : `12px` horizontal, `11px` vertical.
// - Colonne avatar : `40px` + gouttière `12px` = alignement `52px` exact.
// - Connecteurs de fil `connectorTop` / `connectorBottom` (`2px`,
//   `palette.borderStrong`) continus jusqu'aux bords de la rangée.
// ═══════════════════════════════════════════════════════════════════

import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useNativeTheme } from './theme';
import { NATIVE_AVATAR_SIZES } from './tokens';

const AVATAR_COL_WIDTH = NATIVE_AVATAR_SIZES.feed;
const AVATAR_GUTTER = 12;
const VERTICAL_PADDING = 11;

export interface NativeFeedRowProps {
  /** Bannière supérieure (repost, épinglé, réponse) alignée sur la colonne contenu. */
  banner?: ReactNode;
  /** Colonne avatar gauche (`40px`, ex. `<NativeAvatar size="feed" />`). */
  avatar: ReactNode;
  /** Connecteur vertical continu vers le post parent. */
  connectorTop?: boolean;
  /** Connecteur vertical continu vers la réponse suivante. */
  connectorBottom?: boolean;
  /** En-tête de la rangée (`NativeUserHandle` + bouton menu). */
  header?: ReactNode;
  /** Corps du post / médias / citation. */
  children?: ReactNode;
  /** Pied de rangée (ex. `<NativeActionBar />`). */
  footer?: ReactNode;
  /** Masque le séparateur hairline inférieur (utile entre posts d'un même fil). */
  hideDivider?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  testID?: string;
}

export function NativeFeedRow({
  banner,
  avatar,
  connectorTop = false,
  connectorBottom = false,
  header,
  children,
  footer,
  hideDivider = false,
  onPress,
  onLongPress,
  disabled = false,
  style,
  contentStyle,
  accessibilityLabel,
  testID,
}: NativeFeedRowProps) {
  const { palette } = useNativeTheme();

  const inner = (
    <>
      {banner ? (
        <View style={styles.bannerRow}>
          <View style={styles.bannerGutter}>
            {connectorTop ? (
              <View style={[styles.connectorBanner, { backgroundColor: palette.borderStrong }]} />
            ) : null}
          </View>
          <View style={styles.bannerContent}>{banner}</View>
        </View>
      ) : null}

      <View style={styles.mainRow}>
        <View style={styles.avatarCol}>
          {connectorTop && !banner ? (
            <View style={[styles.connectorTop, { backgroundColor: palette.borderStrong }]} />
          ) : null}

          <View style={styles.avatarWrap}>{avatar}</View>

          {connectorBottom ? (
            <View style={[styles.connectorBottom, { backgroundColor: palette.borderStrong }]} />
          ) : null}
        </View>

        <View style={[styles.contentCol, contentStyle]}>
          {header ? <View style={styles.headerSlot}>{header}</View> : null}
          {children}
          {footer ? <View style={styles.footerSlot}>{footer}</View> : null}
        </View>
      </View>
    </>
  );

  const containerStyle = [
    styles.container,
    {
      backgroundColor: palette.background,
      borderBottomWidth: hideDivider ? 0 : StyleSheet.hairlineWidth,
      borderBottomColor: palette.border,
    },
    style,
  ];

  if (onPress || onLongPress) {
    return (
      <Pressable
        onPress={onPress}
        onLongPress={onLongPress}
        disabled={disabled}
        android_ripple={{ color: palette.scrim, borderless: false }}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ disabled }}
        testID={testID}
        style={({ pressed }) => [
          containerStyle,
          pressed ? { backgroundColor: palette.surfaceElevated } : null,
        ]}
      >
        {inner}
      </Pressable>
    );
  }

  return (
    <View style={containerStyle} testID={testID}>
      {inner}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 12,
    paddingVertical: VERTICAL_PADDING,
  },
  bannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  bannerGutter: {
    width: AVATAR_COL_WIDTH,
    marginRight: AVATAR_GUTTER,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
  },
  connectorBanner: {
    width: 2,
    flex: 1,
    marginTop: -VERTICAL_PADDING,
    borderRadius: 1,
  },
  bannerContent: {
    flex: 1,
    minWidth: 0,
  },
  mainRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  avatarCol: {
    width: AVATAR_COL_WIDTH,
    marginRight: AVATAR_GUTTER,
    alignItems: 'center',
  },
  avatarWrap: {
    flexShrink: 0,
  },
  connectorTop: {
    width: 2,
    height: VERTICAL_PADDING + 2,
    marginTop: -VERTICAL_PADDING,
    marginBottom: 2,
    borderRadius: 1,
  },
  connectorBottom: {
    width: 2,
    flex: 1,
    minHeight: 12,
    marginTop: 4,
    marginBottom: -VERTICAL_PADDING,
    borderRadius: 1,
  },
  contentCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  headerSlot: {
    minWidth: 0,
  },
  footerSlot: {
    marginTop: 2,
  },
});
