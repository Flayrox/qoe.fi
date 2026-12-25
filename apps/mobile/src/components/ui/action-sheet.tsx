// =====================================================================
// 📋 ActionSheet — Feuille flottante Liquid Glass (100 % Lucide, RNGH 2)
// =====================================================================
// Architecture visuelle alignée sur `NativeSheet` (`@qoe/ui/native`) :
// - Enveloppe `NativeGlassSurface tier="chrome"` (zéro double-glazing :
//   les cartes de groupes sont en surface opaque `palette.card` avec rayon
//   concentrique `concentricRadius(NATIVE_RADII.xl, 12)`).
// - Vrai `Gesture.Pan()` Reanimated 4 sur la poignée et l'en-tête avec
//   rubber-band vers le haut et fermeture si `translationY > 90 || velocityY > 650`.
// - 100 % Lucide (zéro `SymbolView`, zéro hex brut) avec mappage transitoire
//   des icônes héritées pour les appelants Vagues 2–4.
// =====================================================================

import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import {
  concentricRadius,
  NATIVE_RADII,
  NativeGlassSurface,
  NativeText,
  useNativeTheme,
  type NativeSheetGroup,
  type NativeSheetItem,
} from '@qoe/ui/native';

import { useReduceMotion } from '@/hooks/use-user-settings';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { resolveMotionDuration, SPRING_DISMISS, TIMING_MICRO } from '@/lib/motion';

import { renderCompatibleLucideIcon, type CompatibleIconInput } from './legacy-icon-map';

export interface ActionSheetItem extends Omit<NativeSheetItem, 'icon'> {
  icon?: CompatibleIconInput;
}

export interface ActionSheetGroup extends Omit<NativeSheetGroup, 'items'> {
  items: readonly ActionSheetItem[];
}

export interface ActionSheetProps {
  visible: boolean;
  title?: string;
  subtitle?: string;
  groups: readonly ActionSheetGroup[];
  children?: ReactNode;
  onClose: () => void;
  showCancel?: boolean;
  cancelLabel?: string;
  testID?: string;
}

const SHEET_PADDING = 12;
const GROUP_RADIUS = concentricRadius(NATIVE_RADII.xl, SHEET_PADDING);
const CLOSED_OFFSET = 460;
const DISMISS_TRANSLATION = 90;
const DISMISS_VELOCITY = 650;

export function ActionSheet({
  visible,
  title,
  subtitle,
  groups,
  children,
  onClose,
  showCancel = false,
  cancelLabel,
  testID,
}: ActionSheetProps) {
  const { palette, scheme } = useNativeTheme();
  const reduceMotion = useReduceMotion();
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(visible);

  const backdropProgress = useSharedValue(visible ? 1 : 0);
  const translateY = useSharedValue(visible ? 0 : CLOSED_OFFSET);

  const finishUnmount = useCallback(() => {
    setMounted(false);
  }, []);

  const triggerCloseWithHaptic = useCallback(() => {
    playHaptic('Light');
    onClose();
  }, [onClose]);

  useEffect(() => {
    const duration = resolveMotionDuration(220, reduceMotion, 0);
    if (visible) {
      setMounted(true);
      backdropProgress.value = withTiming(1, { ...TIMING_MICRO, duration });
      translateY.value = reduceMotion
        ? withTiming(0, { duration: 0 })
        : withSpring(0, SPRING_DISMISS);
    } else if (mounted) {
      backdropProgress.value = withTiming(0, { ...TIMING_MICRO, duration });
      translateY.value = withTiming(CLOSED_OFFSET, { ...TIMING_MICRO, duration }, (finished) => {
        if (finished) {
          scheduleOnRN(finishUnmount);
        }
      });
    }
  }, [visible, mounted, reduceMotion, backdropProgress, translateY, finishUnmount]);

  const panGesture = Gesture.Pan()
    .activeOffsetY([-8, 8])
    .onUpdate((event) => {
      if (event.translationY < 0) {
        // Rubber-band progressif vers le haut (résistance élastique).
        const abs = Math.abs(event.translationY);
        translateY.value = -((abs / (1 + abs / 48)) * 0.35);
        backdropProgress.value = 1;
      } else {
        translateY.value = event.translationY;
        backdropProgress.value = interpolate(
          event.translationY,
          [0, CLOSED_OFFSET * 0.7],
          [1, 0.2],
          Extrapolation.CLAMP
        );
      }
    })
    .onEnd((event) => {
      if (event.translationY > DISMISS_TRANSLATION || event.velocityY > DISMISS_VELOCITY) {
        scheduleOnRN(triggerCloseWithHaptic);
        return;
      }
      backdropProgress.value = withTiming(1, {
        ...TIMING_MICRO,
        duration: resolveMotionDuration(160, reduceMotion, 0),
      });
      translateY.value = reduceMotion
        ? withTiming(0, { duration: 0 })
        : withSpring(0, SPRING_DISMISS);
    });

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropProgress.value,
  }));

  const sheetAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  if (!mounted) return null;

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <GestureHandlerRootView style={styles.overlay} testID={testID}>
        <Animated.View
          style={[StyleSheet.absoluteFill, { backgroundColor: palette.overlay }, backdropStyle]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={triggerCloseWithHaptic}
            accessibilityRole="button"
            accessibilityLabel={t('common.close', 'Fermer')}
          />
        </Animated.View>

        <Animated.View
          style={[
            styles.sheetWrapper,
            { paddingBottom: Math.max(insets.bottom, 12) },
            sheetAnimatedStyle,
          ]}
        >
          <NativeGlassSurface
            tier="chrome"
            borderRadius={NATIVE_RADII.xl}
            colorScheme={scheme}
            style={styles.sheetSurface}
            containerStyle={styles.sheetContainer}
          >
            {/* ─── Poignée & en-tête : drag-to-dismiss avec rubber-band ─── */}
            <GestureDetector gesture={panGesture}>
              <View style={styles.handleZone}>
                <View style={[styles.handle, { backgroundColor: palette.borderStrong }]} />
                {title ? (
                  <View style={styles.headerText}>
                    <NativeText variant="subheading" align="center" numberOfLines={2}>
                      {title}
                    </NativeText>
                    {subtitle ? (
                      <NativeText
                        variant="caption"
                        tone="secondary"
                        align="center"
                        numberOfLines={2}
                      >
                        {subtitle}
                      </NativeText>
                    ) : null}
                  </View>
                ) : null}
              </View>
            </GestureDetector>

            <ScrollView
              bounces={false}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.scrollContent}
              style={styles.scrollView}
            >
              {children}

              {groups.map((group, gi) => (
                <View key={group.title ?? `group-${gi}`} style={styles.groupWrap}>
                  {group.title ? (
                    <NativeText variant="overline" tone="secondary" style={styles.groupTitle}>
                      {group.title.toLocaleUpperCase()}
                    </NativeText>
                  ) : null}
                  <View
                    style={[
                      styles.groupCard,
                      {
                        // Surface opaque nette : zéro double-glazing (verre sur verre interdit).
                        backgroundColor: palette.card,
                        borderColor: palette.border,
                      },
                    ]}
                  >
                    {group.items.map((item, ii) => {
                      const ink = item.destructive ? palette.destructive : palette.text;
                      return (
                        <View key={item.key}>
                          {ii > 0 ? (
                            <View
                              style={[styles.itemDivider, { backgroundColor: palette.border }]}
                            />
                          ) : null}
                          <Pressable
                            disabled={item.disabled}
                            onPress={() => {
                              playHaptic('Light');
                              item.onPress();
                            }}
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
                              <View style={styles.iconWrapper}>
                                {renderCompatibleLucideIcon(item.icon, {
                                  size: 20,
                                  color: ink,
                                  strokeWidth: 1.9,
                                })}
                              </View>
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

                            {item.right ? (
                              <View style={styles.rightWrapper}>{item.right}</View>
                            ) : null}
                          </Pressable>
                        </View>
                      );
                    })}
                  </View>
                </View>
              ))}

              {showCancel ? (
                <Pressable
                  onPress={triggerCloseWithHaptic}
                  accessibilityRole="button"
                  accessibilityLabel={cancelLabel ?? t('common.cancel', 'Annuler')}
                  style={({ pressed }) => [
                    styles.cancelButton,
                    {
                      backgroundColor: pressed ? palette.surfaceSelected : 'transparent',
                    },
                  ]}
                >
                  <NativeText variant="callout" tone="secondary">
                    {cancelLabel ?? t('common.cancel', 'Annuler')}
                  </NativeText>
                </Pressable>
              ) : null}
            </ScrollView>
          </NativeGlassSurface>
        </Animated.View>
      </GestureHandlerRootView>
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
    alignSelf: 'center',
    paddingHorizontal: 10,
  },
  sheetContainer: {
    width: '100%',
  },
  sheetSurface: {
    padding: SHEET_PADDING,
    borderRadius: NATIVE_RADII.xl,
    borderCurve: 'continuous',
  },
  handleZone: {
    alignItems: 'center',
    justifyContent: 'center',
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
  scrollView: {
    flexGrow: 0,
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
    paddingVertical: 12,
    paddingHorizontal: 14,
    minHeight: 50,
    gap: 12,
  },
  iconWrapper: {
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
  rightWrapper: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
  },
  itemDivider: {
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
