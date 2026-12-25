// =====================================================================
// 📑 native-menu.tsx — Menus natifs iOS (UIMenu) / Android (M3 Dropdown)
// =====================================================================
// Délègue à `@expo/ui/community/menu` (`MenuView`) sur iOS et Android
// avec garde runtime sûr (`requireOptionalNativeModule('ExpoUI')`) : si
// le module natif est indisponible (Expo Go, tests Vitest), bascule
// automatiquement sur `NativeSheet` 100 % Lucide sans jamais planter.
// Jumeau Web : `native-menu.web.tsx` (popover `NativeGlassSurface`,
// zéro `console.warn` no-op).
// =====================================================================

import { requireOptionalNativeModule } from 'expo';
import { Check, type LucideIcon } from 'lucide-react-native';
import { isValidElement, useMemo, useState, type ComponentType, type ReactNode } from 'react';
import { Platform, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MenuAction, MenuComponentProps, NativeActionEvent } from '@expo/ui/community/menu';
import {
  NativeSheet,
  useNativeTheme,
  type NativeSheetGroup,
  type NativeSheetItem,
} from '@qoe/ui/native';

import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

export interface NativeMenuAction {
  id: string;
  title: string;
  /** Icône Lucide utilisée pour le repli Web / NativeSheet. */
  icon?: LucideIcon | ReactNode;
  /** Nom SF Symbol optionnel transmis au menu système iOS (`MenuView`). */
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
  /** Ouvre sur appui long (menu contextuel) au lieu d'un tap simple. */
  openOnLongPress?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  children: ReactNode;
}

type ExpoMenuViewComponent = ComponentType<MenuComponentProps>;

function loadNativeMenuView(): ExpoMenuViewComponent | null {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') {
    return null;
  }
  try {
    if (!requireOptionalNativeModule('ExpoUI')) {
      return null;
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('@expo/ui/community/menu') as { MenuView?: ExpoMenuViewComponent };
    return mod.MenuView ?? null;
  } catch {
    return null;
  }
}

const NativeMenuView = loadNativeMenuView();

function toExpoMenuActions(actions: readonly NativeMenuAction[]): MenuAction[] {
  const out: MenuAction[] = [];
  for (const action of actions) {
    if (action.hidden) continue;
    const mapped: MenuAction = {
      id: action.id,
      title: action.title,
      state: action.selected ? 'on' : undefined,
      attributes:
        action.destructive || action.disabled
          ? {
              destructive: action.destructive,
              disabled: action.disabled,
            }
          : undefined,
      image:
        Platform.OS === 'ios' && action.sfSymbol
          ? (action.sfSymbol as MenuAction['image'])
          : undefined,
      displayInline: action.displayInline,
      subactions: action.subactions ? toExpoMenuActions(action.subactions) : undefined,
    };
    out.push(mapped);
  }
  return out;
}

function renderActionIcon(icon: NativeMenuAction['icon'], color: string): ReactNode {
  if (!icon) return null;
  if (isValidElement(icon)) return icon;
  if (
    typeof icon === 'function' ||
    (typeof icon === 'object' && icon !== null && '$$typeof' in icon)
  ) {
    const Icon = icon as LucideIcon;
    return <Icon size={20} color={color} strokeWidth={1.9} />;
  }
  return icon;
}

function toFallbackGroups(
  actions: readonly NativeMenuAction[],
  primaryColor: string,
  textColor: string,
  destructiveColor: string,
  onSelect: (id: string) => void
): NativeSheetGroup[] {
  const groups: NativeSheetGroup[] = [];
  const standalone: NativeSheetItem[] = [];

  for (const action of actions) {
    if (action.hidden) continue;
    if (action.subactions && action.subactions.length > 0) {
      if (standalone.length > 0) {
        groups.push({ items: [...standalone] });
        standalone.length = 0;
      }
      const subItems: NativeSheetItem[] = action.subactions
        .filter((sub) => !sub.hidden)
        .map((sub) => {
          const ink = sub.destructive ? destructiveColor : textColor;
          return {
            key: sub.id,
            label: sub.title,
            icon: renderActionIcon(sub.icon, ink),
            destructive: sub.destructive,
            disabled: sub.disabled,
            right: sub.selected ? (
              <Check size={18} color={primaryColor} strokeWidth={2.2} />
            ) : undefined,
            onPress: () => onSelect(sub.id),
          };
        });
      if (subItems.length > 0) {
        groups.push({ title: action.title || undefined, items: subItems });
      }
      continue;
    }

    const ink = action.destructive ? destructiveColor : textColor;
    standalone.push({
      key: action.id,
      label: action.title,
      icon: renderActionIcon(action.icon, ink),
      destructive: action.destructive,
      disabled: action.disabled,
      right: action.selected ? (
        <Check size={18} color={primaryColor} strokeWidth={2.2} />
      ) : undefined,
      onPress: () => onSelect(action.id),
    });
  }

  if (standalone.length > 0) {
    groups.push({ items: standalone });
  }
  return groups;
}

function NativeMenuBase({
  actions,
  onSelect,
  title,
  openOnLongPress = false,
  disabled = false,
  style,
  testID,
  children,
}: NativeMenuProps) {
  const { scheme, palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const [fallbackOpen, setFallbackOpen] = useState(false);

  const mappedActions = useMemo(() => toExpoMenuActions(actions), [actions]);

  if (disabled) {
    return (
      <View style={style} testID={testID}>
        {children}
      </View>
    );
  }

  if (NativeMenuView) {
    const handlePressAction = (event: NativeActionEvent) => {
      const id = event?.nativeEvent?.event;
      if (!id) return;
      playHaptic('Selection');
      onSelect(id);
    };

    return (
      <NativeMenuView
        title={title}
        colorScheme={scheme}
        actions={mappedActions}
        shouldOpenOnLongPress={openOnLongPress}
        onPressAction={handlePressAction}
        style={style}
        testID={testID}
      >
        {children}
      </NativeMenuView>
    );
  }

  // Repli sûr (Expo Go / tests) : NativeSheet 100 % Lucide
  const groups = toFallbackGroups(
    actions,
    palette.primary,
    palette.text,
    palette.destructive,
    (id) => {
      setFallbackOpen(false);
      playHaptic('Selection');
      onSelect(id);
    }
  );

  return (
    <>
      <Pressable
        onPress={openOnLongPress ? undefined : () => setFallbackOpen(true)}
        onLongPress={
          openOnLongPress
            ? () => {
                playHaptic('Medium');
                setFallbackOpen(true);
              }
            : undefined
        }
        style={style}
        testID={testID}
      >
        {children}
      </Pressable>

      <NativeSheet
        visible={fallbackOpen}
        onClose={() => setFallbackOpen(false)}
        title={title}
        groups={groups}
        bottomInset={insets.bottom}
        cancelLabel={t('common.cancel', 'Annuler')}
        closeAccessibilityLabel={t('common.close', 'Fermer')}
      />
    </>
  );
}

export function NativeDropdownMenu(props: NativeMenuProps) {
  return <NativeMenuBase {...props} openOnLongPress={props.openOnLongPress ?? false} />;
}

export function NativeContextMenu(props: NativeMenuProps) {
  return <NativeMenuBase {...props} openOnLongPress={props.openOnLongPress ?? true} />;
}
