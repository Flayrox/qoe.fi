// =====================================================================
// 📑 native-menu.web.tsx — Popover léger Liquid Glass sur Expo Web
// =====================================================================
// Remplace `@expo/ui/community/menu` (no-op + console.warn sur Web) par
// un popover léger `NativeGlassSurface tier="chrome"` 100 % Lucide,
// zéro hex brut, zéro avertissement console.
// =====================================================================

import { Check, type LucideIcon } from 'lucide-react-native';
import {
  isValidElement,
  useEffect,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {
  concentricRadius,
  NATIVE_RADII,
  NativeGlassSurface,
  NativeText,
  useNativeTheme,
} from '@qoe/ui/native';

import { t } from '@/lib/i18n';

export interface NativeMenuAction {
  id: string;
  title: string;
  /** Icône Lucide ou ReactNode affiché à gauche du libellé. */
  icon?: LucideIcon | ReactNode;
  /** Conservé pour parité d'API avec `native-menu.tsx` (ignoré sur Web). */
  sfSymbol?: string;
  destructive?: boolean;
  disabled?: boolean;
  hidden?: boolean;
  selected?: boolean;
  subactions?: readonly NativeMenuAction[];
  displayInline?: boolean;
}

export interface NativeMenuProps {
  actions: readonly NativeMenuAction[];
  onSelect: (actionId: string) => void;
  title?: string;
  /** Ouvre sur clic droit / appui long au lieu d'un clic simple. */
  openOnLongPress?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  children: ReactNode;
}

interface AnchorRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const POPOVER_PADDING = 6;
const POPOVER_WIDTH = 248;
const ITEM_RADIUS = concentricRadius(NATIVE_RADII.lg, POPOVER_PADDING);

function renderIcon(icon: NativeMenuAction['icon'], color: string): ReactNode {
  if (!icon) return null;
  if (isValidElement(icon)) return icon;
  if (
    typeof icon === 'function' ||
    (typeof icon === 'object' && icon !== null && '$$typeof' in icon)
  ) {
    const Icon = icon as LucideIcon;
    return <Icon size={16} color={color} strokeWidth={1.9} />;
  }
  return icon;
}

interface FlatSection {
  title?: string;
  items: readonly NativeMenuAction[];
}

function flattenSections(actions: readonly NativeMenuAction[]): FlatSection[] {
  const sections: FlatSection[] = [];
  const current: NativeMenuAction[] = [];

  for (const action of actions) {
    if (action.hidden) continue;
    if (action.subactions && action.subactions.length > 0) {
      if (current.length > 0) {
        sections.push({ items: [...current] });
        current.length = 0;
      }
      const visibleSubs = action.subactions.filter((sub) => !sub.hidden);
      if (visibleSubs.length > 0) {
        sections.push({ title: action.title || undefined, items: visibleSubs });
      }
      continue;
    }
    current.push(action);
  }

  if (current.length > 0) {
    sections.push({ items: current });
  }
  return sections;
}

function NativeMenuWebBase({
  actions,
  onSelect,
  title,
  openOnLongPress = false,
  disabled = false,
  style,
  testID,
  children,
}: NativeMenuProps) {
  const { palette, scheme } = useNativeTheme();
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const triggerRef = useRef<ComponentRef<typeof View>>(null);
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<AnchorRect | null>(null);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (disabled) {
    return (
      <View style={style} testID={testID}>
        {children}
      </View>
    );
  }

  const openMenu = () => {
    const node = triggerRef.current;
    if (node && typeof node.measureInWindow === 'function') {
      node.measureInWindow((x: number, y: number, width: number, height: number) => {
        setAnchor({ x, y, width, height });
        setOpen(true);
      });
    } else {
      setAnchor(null);
      setOpen(true);
    }
  };

  const sections = flattenSections(actions);
  const left = anchor
    ? Math.max(12, Math.min(anchor.x, viewportWidth - POPOVER_WIDTH - 12))
    : Math.max(12, (viewportWidth - POPOVER_WIDTH) / 2);
  const preferredTop = anchor ? anchor.y + anchor.height + 6 : viewportHeight * 0.28;
  const top = Math.max(12, Math.min(preferredTop, viewportHeight - 260));

  const webContextMenuProp = openOnLongPress
    ? {
        onContextMenu: (event: { preventDefault?: () => void }) => {
          event.preventDefault?.();
          openMenu();
        },
      }
    : undefined;

  return (
    <>
      <View ref={triggerRef} style={style} testID={testID} {...webContextMenuProp}>
        <Pressable
          onPress={openOnLongPress ? undefined : openMenu}
          onLongPress={openOnLongPress ? openMenu : undefined}
          accessibilityRole="button"
        >
          {children}
        </Pressable>
      </View>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setOpen(false)}
            accessibilityRole="button"
            accessibilityLabel={t('common.close', 'Fermer')}
          />

          <View style={[styles.popoverWrap, { top, left }]}>
            <NativeGlassSurface
              tier="chrome"
              borderRadius={NATIVE_RADII.lg}
              colorScheme={scheme}
              style={styles.popoverSurface}
            >
              {title ? (
                <NativeText
                  variant="micro"
                  tone="secondary"
                  numberOfLines={1}
                  style={styles.menuTitle}
                >
                  {title}
                </NativeText>
              ) : null}

              {sections.map((section, sectionIdx) => (
                <View key={section.title ?? `sec-${sectionIdx}`}>
                  {sectionIdx > 0 ? (
                    <View style={[styles.separator, { backgroundColor: palette.border }]} />
                  ) : null}
                  {section.title ? (
                    <NativeText
                      variant="overline"
                      tone="tertiary"
                      numberOfLines={1}
                      style={styles.sectionTitle}
                    >
                      {section.title.toLocaleUpperCase()}
                    </NativeText>
                  ) : null}

                  {section.items.map((item) => {
                    const ink = item.destructive ? palette.destructive : palette.text;
                    return (
                      <Pressable
                        key={item.id}
                        disabled={item.disabled}
                        onPress={() => {
                          setOpen(false);
                          onSelect(item.id);
                        }}
                        accessibilityRole="menuitem"
                        accessibilityLabel={item.title}
                        accessibilityState={{
                          disabled: Boolean(item.disabled),
                          selected: Boolean(item.selected),
                        }}
                        style={({ pressed }) => [
                          styles.item,
                          pressed ? { backgroundColor: palette.surfaceSelected } : null,
                          item.disabled ? styles.disabled : null,
                        ]}
                      >
                        {item.icon ? (
                          <View style={styles.iconSlot}>{renderIcon(item.icon, ink)}</View>
                        ) : null}
                        <NativeText
                          variant="footnoteStrong"
                          color={ink}
                          numberOfLines={1}
                          style={styles.itemLabel}
                        >
                          {item.title}
                        </NativeText>
                        {item.selected ? (
                          <Check size={15} color={palette.primary} strokeWidth={2.2} />
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </NativeGlassSurface>
          </View>
        </View>
      </Modal>
    </>
  );
}

export function NativeDropdownMenu(props: NativeMenuProps) {
  return <NativeMenuWebBase {...props} openOnLongPress={props.openOnLongPress ?? false} />;
}

export function NativeContextMenu(props: NativeMenuProps) {
  return <NativeMenuWebBase {...props} openOnLongPress={props.openOnLongPress ?? true} />;
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
  },
  popoverWrap: {
    position: 'absolute',
    width: POPOVER_WIDTH,
  },
  popoverSurface: {
    padding: POPOVER_PADDING,
  },
  menuTitle: {
    paddingHorizontal: 10,
    paddingTop: 6,
    paddingBottom: 4,
  },
  sectionTitle: {
    paddingHorizontal: 10,
    paddingTop: 6,
    paddingBottom: 2,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 4,
    marginHorizontal: 8,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 38,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: ITEM_RADIUS,
  },
  iconSlot: {
    width: 18,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  itemLabel: {
    flex: 1,
    minWidth: 0,
  },
  disabled: {
    opacity: 0.4,
  },
});
