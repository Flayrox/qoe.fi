// ═══════════════════════════════════════════════════════════════════
// 📑 NativeStickyTabs — barre d'onglets soulignés façon X / Instagram
// ═══════════════════════════════════════════════════════════════════
// Indicateur inférieur animé `height: 2.5`, rayon pilule, centré sur
// l'onglet actif (`palette.primary` ou `palette.text` en mode `monochrome`),
// séparateur inférieur `hairline`, mode défilant au-delà de 3 onglets et
// mode `icon` pour les grilles profil.
// ═══════════════════════════════════════════════════════════════════

import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { NativeText } from './Text';
import { useNativeTheme } from './theme';
import { NATIVE_MOTION, NATIVE_RADII } from './tokens';

export interface NativeStickyTabItem<K extends string = string> {
  key: K;
  label?: string;
  icon?: ReactNode;
  badge?: number | string;
  accessibilityLabel?: string;
  disabled?: boolean;
}

export type NativeStickyTabsMode = 'label' | 'icon' | 'both';
export type NativeStickyTabsTone = 'brand' | 'monochrome';

export interface NativeStickyTabsProps<K extends string = string> {
  items: readonly NativeStickyTabItem<K>[];
  value: K;
  onChange: (next: K) => void;
  /** Couleur de l'indicateur inférieur (`brand` vermillon ou `monochrome` encre). */
  tone?: NativeStickyTabsTone;
  /** Autorise le défilement horizontal (défaut : `items.length > 3`). */
  scrollable?: boolean;
  /** Affiche le texte, l'icône seule (profil) ou les deux. */
  mode?: NativeStickyTabsMode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

interface TabRect {
  x: number;
  width: number;
}

export function NativeStickyTabs<K extends string = string>({
  items,
  value,
  onChange,
  tone = 'brand',
  scrollable,
  mode = 'both',
  style,
  testID,
}: NativeStickyTabsProps<K>) {
  const { palette, reduceMotion } = useNativeTheme();
  const isScrollable = scrollable ?? items.length > 3;
  const indicatorColor = tone === 'monochrome' ? palette.text : palette.primary;

  const [rects, setRects] = useState<Record<string, TabRect>>({});
  const indicatorX = useRef(new Animated.Value(0)).current;
  const indicatorW = useRef(new Animated.Value(0)).current;
  const hasMeasured = useRef(false);

  const activeRect = rects[value];

  useEffect(() => {
    if (!activeRect) return;
    const inset = Math.min(16, Math.max(8, activeRect.width * 0.18));
    const targetW = Math.max(24, activeRect.width - inset * 2);
    const targetX = activeRect.x + (activeRect.width - targetW) / 2;

    if (!hasMeasured.current || reduceMotion) {
      hasMeasured.current = true;
      indicatorX.setValue(targetX);
      indicatorW.setValue(targetW);
      return;
    }

    Animated.parallel([
      Animated.timing(indicatorX, {
        toValue: targetX,
        duration: NATIVE_MOTION.normal,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
      Animated.timing(indicatorW, {
        toValue: targetW,
        duration: NATIVE_MOTION.normal,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
    ]).start();
  }, [activeRect, indicatorX, indicatorW, reduceMotion]);

  const handleItemLayout = (key: string) => (event: LayoutChangeEvent) => {
    const { x, width } = event.nativeEvent.layout;
    setRects((prev) => {
      const existing = prev[key];
      if (existing && Math.abs(existing.x - x) < 0.5 && Math.abs(existing.width - width) < 0.5) {
        return prev;
      }
      return { ...prev, [key]: { x, width } };
    });
  };

  const track = (
    <View style={[styles.row, !isScrollable ? styles.rowStretch : null]}>
      {items.map((item) => {
        const active = item.key === value;
        const showIcon = mode === 'icon' || mode === 'both';
        const showLabel = mode === 'label' || mode === 'both';

        return (
          <Pressable
            key={item.key}
            onPress={() => onChange(item.key)}
            onLayout={handleItemLayout(item.key)}
            disabled={item.disabled}
            android_ripple={{ color: palette.scrim, borderless: false }}
            accessibilityRole="tab"
            accessibilityLabel={item.accessibilityLabel ?? item.label ?? item.key}
            accessibilityState={{ selected: active, disabled: Boolean(item.disabled) }}
            style={({ pressed }) => [
              styles.tab,
              !isScrollable ? styles.tabEqual : styles.tabScrollable,
              pressed ? { opacity: 0.7 } : null,
              item.disabled ? styles.disabled : null,
            ]}
          >
            {showIcon && item.icon ? <View style={styles.iconSlot}>{item.icon}</View> : null}
            {showLabel && item.label ? (
              <NativeText
                variant={active ? 'footnoteStrong' : 'footnote'}
                tone={active ? 'default' : 'secondary'}
                numberOfLines={1}
              >
                {item.label}
              </NativeText>
            ) : null}
            {item.badge !== undefined && item.badge !== '' && item.badge !== 0 ? (
              <View
                style={[
                  styles.badge,
                  {
                    backgroundColor: active ? palette.primarySoft : palette.surfaceElevated,
                  },
                ]}
              >
                <NativeText
                  variant="micro"
                  color={active ? palette.primary : palette.textSecondary}
                  tabularNums
                  scale={false}
                >
                  {item.badge}
                </NativeText>
              </View>
            ) : null}

            {/* Indicateur statique de repli avant mesure du layout */}
            {active && !activeRect ? (
              <View style={[styles.staticIndicator, { backgroundColor: indicatorColor }]} />
            ) : null}
          </Pressable>
        );
      })}

      {activeRect ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.indicator,
            {
              backgroundColor: indicatorColor,
              left: indicatorX,
              width: indicatorW,
            },
          ]}
        />
      ) : null}
    </View>
  );

  return (
    <View
      accessibilityRole="tablist"
      testID={testID}
      style={[
        styles.container,
        {
          backgroundColor: palette.background,
          borderBottomColor: palette.border,
        },
        style,
      ]}
    >
      {isScrollable ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          {track}
        </ScrollView>
      ) : (
        track
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  scrollContent: {
    paddingHorizontal: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'stretch',
    position: 'relative',
  },
  rowStretch: {
    width: '100%',
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingVertical: 11,
    position: 'relative',
  },
  tabEqual: {
    flex: 1,
    paddingHorizontal: 8,
  },
  tabScrollable: {
    paddingHorizontal: 14,
  },
  iconSlot: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: NATIVE_RADII.pill,
    borderCurve: 'continuous',
  },
  indicator: {
    position: 'absolute',
    bottom: 0,
    height: 2.5,
    borderRadius: NATIVE_RADII.pill,
  },
  staticIndicator: {
    position: 'absolute',
    bottom: 0,
    left: 14,
    right: 14,
    height: 2.5,
    borderRadius: NATIVE_RADII.pill,
  },
  disabled: {
    opacity: 0.4,
  },
});
