// ═══════════════════════════════════════════════════════════════════
// 📋 NativeSheet — feuille flottante 100 % Lucide, concentrique, swipe-down
// ═══════════════════════════════════════════════════════════════════
// Remplace `apps/mobile/src/components/ui/action-sheet.tsx` :
// - 100 % Lucide (`icon` accepte un composant Lucide ou un ReactNode ;
//   zéro `SymbolView`).
// - Poignée `36×4` (`palette.borderStrong`) avec vrai geste swipe-to-dismiss.
// - Géométrie concentrique : feuille `R=28`, padding `12` → groupe interne
//   `R=16` (`concentricRadius(28, 12)`), sans verre sur verre.
// - Respecte `reduceMotion`, `reduceTransparency` et `highContrast`.
// ═══════════════════════════════════════════════════════════════════

import {
  isValidElement,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import {
  Animated,
  Easing,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { NativeGlassSurface } from './Glass';
import { NativeText } from './Text';
import { useNativeTheme } from './theme';
import { concentricRadius, NATIVE_RADII } from './tokens';

export type NativeSheetIconComponent = ComponentType<{
  size?: number;
  color?: string;
  strokeWidth?: number;
}>;

export interface NativeSheetItem {
  key: string;
  label: string;
  description?: string;
  /** Composant icône Lucide ou élément ReactNode déjà rendu. */
  icon?: NativeSheetIconComponent | ReactNode;
  destructive?: boolean;
  disabled?: boolean;
  right?: ReactNode;
  onPress: () => void;
}

export interface NativeSheetGroup {
  title?: string;
  items: readonly NativeSheetItem[];
}

export interface NativeSheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  groups?: readonly NativeSheetGroup[];
  /** Contenu libre (filtres Explorer, réglages Aa, formulaire de signalement…). */
  children?: ReactNode;
  showCancel?: boolean;
  cancelLabel?: string;
  closeAccessibilityLabel?: string;
  /** Enveloppe chrome en verre liquide (défaut true) ou surface opaque. */
  glass?: boolean;
  /** Active le balayage vers le bas pour fermer (défaut true). */
  swipeToDismiss?: boolean;
  /** Marge inférieure (ex. `insets.bottom`). */
  bottomInset?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const SHEET_PADDING = 12;
const GROUP_RADIUS = concentricRadius(NATIVE_RADII.xl, SHEET_PADDING);
const DISMISS_DISTANCE = 96;

function renderSheetIcon(icon: NativeSheetItem['icon'], color: string): ReactNode {
  if (!icon) return null;
  if (isValidElement(icon)) return icon;
  if (
    typeof icon === 'function' ||
    (typeof icon === 'object' && icon !== null && '$$typeof' in icon)
  ) {
    const Icon = icon as NativeSheetIconComponent;
    return <Icon size={20} color={color} strokeWidth={1.9} />;
  }
  return icon;
}

export function NativeSheet({
  visible,
  onClose,
  title,
  subtitle,
  groups,
  children,
  showCancel = false,
  cancelLabel = 'Annuler',
  closeAccessibilityLabel = 'Fermer',
  glass = true,
  swipeToDismiss = true,
  bottomInset = 16,
  style,
  testID,
}: NativeSheetProps) {
  const { palette, scheme, reduceMotion } = useNativeTheme();
  const [mounted, setMounted] = useState(visible);

  const backdropAnim = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const translateY = useRef(new Animated.Value(visible ? 0 : 420)).current;
  const duration = reduceMotion ? 0 : 220;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      Animated.parallel([
        Animated.timing(backdropAnim, {
          toValue: 1,
          duration,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: 0,
          duration,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
    } else if (mounted) {
      Animated.parallel([
        Animated.timing(backdropAnim, {
          toValue: 0,
          duration,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: 420,
          duration,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) setMounted(false);
      });
    }
  }, [visible, mounted, backdropAnim, translateY, duration]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) =>
          swipeToDismiss && gesture.dy > 8 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderMove: (_, gesture) => {
          if (gesture.dy > 0) {
            translateY.setValue(gesture.dy);
          }
        },
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dy > DISMISS_DISTANCE || gesture.vy > 0.85) {
            onClose();
            return;
          }
          Animated.timing(translateY, {
            toValue: 0,
            duration: reduceMotion ? 0 : 180,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }).start();
        },
      }),
    [swipeToDismiss, translateY, onClose, reduceMotion]
  );

  if (!mounted) return null;

  const sheetBody = (
    <>
      <View {...(swipeToDismiss ? panResponder.panHandlers : undefined)} style={styles.handleZone}>
        <View style={[styles.handle, { backgroundColor: palette.borderStrong }]} />
        {title ? (
          <View style={styles.headerText}>
            <NativeText variant="subheading" align="center" numberOfLines={2}>
              {title}
            </NativeText>
            {subtitle ? (
              <NativeText variant="caption" tone="secondary" align="center" numberOfLines={2}>
                {subtitle}
              </NativeText>
            ) : null}
          </View>
        ) : null}
      </View>

      <ScrollView
        bounces
        showsVerticalScrollIndicator={false}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
      >
        {children}

        {groups?.map((group, groupIndex) => (
          <View key={group.title ?? `group-${groupIndex}`} style={styles.groupWrap}>
            {group.title ? (
              <NativeText variant="overline" tone="secondary" style={styles.groupTitle}>
                {group.title.toLocaleUpperCase()}
              </NativeText>
            ) : null}
            <View
              style={[
                styles.groupCard,
                {
                  // Surface nette sans double verre : `card` en mode verre,
                  // `surfaceElevated` sur feuille opaque.
                  backgroundColor: glass ? palette.card : palette.surfaceElevated,
                  borderColor: palette.border,
                },
              ]}
            >
              {group.items.map((item, itemIndex) => {
                const ink = item.destructive ? palette.destructive : palette.text;
                return (
                  <View key={item.key}>
                    {itemIndex > 0 ? (
                      <View style={[styles.divider, { backgroundColor: palette.border }]} />
                    ) : null}
                    <Pressable
                      disabled={item.disabled}
                      onPress={item.onPress}
                      android_ripple={{ color: palette.scrim, borderless: false }}
                      accessibilityRole="button"
                      accessibilityLabel={item.label}
                      accessibilityState={{ disabled: Boolean(item.disabled) }}
                      style={({ pressed }) => [
                        styles.item,
                        pressed ? { backgroundColor: palette.surfaceSelected } : null,
                        item.disabled ? styles.disabled : null,
                      ]}
                    >
                      {item.icon ? (
                        <View style={styles.iconSlot}>{renderSheetIcon(item.icon, ink)}</View>
                      ) : null}
                      <View style={styles.itemBody}>
                        <NativeText variant="callout" color={ink} numberOfLines={1}>
                          {item.label}
                        </NativeText>
                        {item.description ? (
                          <NativeText variant="caption" tone="secondary" numberOfLines={2}>
                            {item.description}
                          </NativeText>
                        ) : null}
                      </View>
                      {item.right ? <View style={styles.rightSlot}>{item.right}</View> : null}
                    </Pressable>
                  </View>
                );
              })}
            </View>
          </View>
        ))}

        {showCancel ? (
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={cancelLabel}
            style={({ pressed }) => [
              styles.cancelButton,
              {
                backgroundColor: pressed ? palette.surfaceSelected : 'transparent',
              },
            ]}
          >
            <NativeText variant="callout" tone="secondary">
              {cancelLabel}
            </NativeText>
          </Pressable>
        ) : null}
      </ScrollView>
    </>
  );

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.overlay} testID={testID}>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: palette.overlay, opacity: backdropAnim },
          ]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={closeAccessibilityLabel}
          />
        </Animated.View>

        <Animated.View
          style={[
            styles.sheetWrapper,
            {
              paddingBottom: Math.max(bottomInset, 12),
              transform: [{ translateY }],
            },
            style,
          ]}
        >
          {glass ? (
            <NativeGlassSurface
              tier="chrome"
              borderRadius={NATIVE_RADII.xl}
              colorScheme={scheme}
              style={styles.sheetSurface}
              containerStyle={styles.sheetContainer}
            >
              {sheetBody}
            </NativeGlassSurface>
          ) : (
            <View
              style={[
                styles.sheetSurface,
                styles.opaqueSheet,
                {
                  backgroundColor: palette.card,
                  borderColor: palette.borderStrong,
                },
              ]}
            >
              {sheetBody}
            </View>
          )}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetWrapper: {
    width: '100%',
    maxWidth: 500,
    maxHeight: '86%',
    alignSelf: 'center',
    paddingHorizontal: 10,
  },
  sheetContainer: {
    width: '100%',
    flexShrink: 1,
  },
  sheetSurface: {
    padding: SHEET_PADDING,
    borderRadius: NATIVE_RADII.xl,
    borderCurve: 'continuous',
    flexShrink: 1,
  },
  opaqueSheet: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  handleZone: {
    alignItems: 'center',
    paddingTop: 2,
    paddingBottom: 10,
    gap: 8,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: NATIVE_RADII.pill,
  },
  headerText: {
    gap: 2,
    paddingHorizontal: 8,
  },
  scroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  scrollContent: {
    gap: 10,
  },
  groupWrap: {
    gap: 6,
  },
  groupTitle: {
    paddingHorizontal: 8,
  },
  groupCard: {
    borderRadius: GROUP_RADIUS,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 50,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
  },
  iconSlot: {
    width: 24,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  itemBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  rightSlot: {
    flexShrink: 0,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 14,
  },
  disabled: {
    opacity: 0.4,
  },
  cancelButton: {
    borderRadius: GROUP_RADIUS,
    borderCurve: 'continuous',
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
});
