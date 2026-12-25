// =====================================================================
// ⚙️ settings-ui — Kit UI des écrans Réglages (100 % Lucide, safe-area)
// =====================================================================
// Adaptateurs fins autour de `@qoe/ui/native` : coquille d'écran avec
// en-tête liquide calé sur `useSafeAreaInsets().top`, sections, rangées
// lien/toggle/select (ActionSheet Lucide), rangées d'action et notes.
// =====================================================================

import { CheckCircle2, Circle, type LucideIcon } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  NativeActionRow,
  NativeFootnote,
  NativeListRow,
  NativeListSection,
  NativeListSeparator,
  NativeScreen,
  NativeSelectRow,
  NativeToggleRow,
  useNativeTheme,
} from '@qoe/ui/native';
import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import { ActionSheet, type ActionSheetGroup } from '@/components/ui/action-sheet';
import { NativeKeyboardAwareScrollView } from '@/components/ui/keyboard';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

export const SUB_HEADER_OFFSET = 56;

// ─── Coquille d'écran ────────────────────────────────────────────────

export function SettingsScreenShell({
  title,
  subtitle,
  rightComponent,
  keyboardAware = false,
  children,
}: {
  title: string;
  subtitle?: string;
  rightComponent?: ReactNode;
  keyboardAware?: boolean;
  children: ReactNode;
}) {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const contentStyle: StyleProp<ViewStyle> = [
    styles.content,
    {
      paddingTop: insets.top + SUB_HEADER_OFFSET,
      paddingBottom: Math.max(insets.bottom, 16) + 48,
    },
  ];

  return (
    <View style={[styles.root, { backgroundColor: palette.background }]}>
      <CustomSubHeader title={title} subtitle={subtitle} rightComponent={rightComponent} />
      {keyboardAware ? (
        <NativeKeyboardAwareScrollView
          style={styles.root}
          contentContainerStyle={contentStyle}
          keyboardShouldPersistTaps="handled"
          bottomOffset={24}
        >
          {children}
        </NativeKeyboardAwareScrollView>
      ) : (
        <NativeScreen
          scroll
          edges={['bottom']}
          contentContainerStyle={contentStyle}
          padded
          scrollProps={{ keyboardShouldPersistTaps: 'handled' }}
        >
          {children}
        </NativeScreen>
      )}
    </View>
  );
}

// ─── Section ─────────────────────────────────────────────────────────

export function SettingsSection({
  title,
  children,
  style,
}: {
  title?: string;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <NativeListSection title={title} style={style}>
      {children}
    </NativeListSection>
  );
}

/** Sépare les rangées d'une même carte (trait fin, aligné sur le texte). */
export function SettingsRowSeparator() {
  return <NativeListSeparator />;
}

// ─── Rangée lien (chevron) ───────────────────────────────────────────

export function SettingsLinkRow({
  icon: Icon,
  label,
  description,
  onPress,
  right,
  destructive,
  loading,
  disabled,
}: {
  icon: LucideIcon;
  label: string;
  description?: string;
  onPress: () => void;
  right?: ReactNode;
  destructive?: boolean;
  loading?: boolean;
  disabled?: boolean;
}) {
  const { palette } = useNativeTheme();
  return (
    <NativeListRow
      icon={
        <Icon
          size={18}
          color={destructive ? palette.destructive : palette.primary}
          strokeWidth={1.9}
        />
      }
      label={label}
      description={description}
      onPress={() => {
        playHaptic('Selection');
        onPress();
      }}
      destructive={destructive}
      loading={loading}
      disabled={disabled}
      right={right}
      showChevron={!right}
    />
  );
}

// ─── Rangée toggle ───────────────────────────────────────────────────

export function SettingsToggleRow({
  label,
  description,
  value,
  onChange,
  disabled,
}: {
  label: string;
  description?: string;
  value: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <NativeToggleRow
      label={label}
      description={description}
      value={value}
      onValueChange={(next) => {
        playHaptic(next ? 'ToggleOn' : 'ToggleOff');
        onChange(next);
      }}
      disabled={disabled}
    />
  );
}

// ─── Rangée select (ActionSheet) ─────────────────────────────────────

export interface SettingsSelectOption {
  value: string;
  label: string;
}

export function SettingsSelectRow({
  label,
  description,
  value,
  options,
  onChange,
  onOpen,
  disabled,
}: {
  label: string;
  description?: string;
  value: string;
  options: SettingsSelectOption[];
  onChange: (value: string) => void;
  /** Surcharge pour intercepter l'ouverture (ex. quitter provisoirement l'écran). */
  onOpen?: () => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);

  const openSheet = () => {
    playHaptic('Light');
    if (onOpen) {
      onOpen();
      return;
    }
    setOpen(true);
  };

  const group: ActionSheetGroup = {
    items: options.map((option) => ({
      key: option.value,
      label: option.label,
      icon: option.value === value ? CheckCircle2 : Circle,
      onPress: () => {
        setOpen(false);
        if (option.value !== value) {
          playHaptic('Selection');
          onChange(option.value);
        }
      },
    })),
  };

  return (
    <>
      <NativeSelectRow
        label={label}
        description={description}
        valueLabel={selected?.label ?? value}
        onPress={openSheet}
        disabled={disabled}
      />
      <ActionSheet visible={open} title={label} onClose={() => setOpen(false)} groups={[group]} />
    </>
  );
}

// ─── Rangée destructive / action seule ───────────────────────────────

export function SettingsActionRow({
  label,
  onPress,
  destructive,
  disabled,
  busy,
}: {
  label: string;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
  busy?: boolean;
}) {
  return (
    <NativeActionRow
      label={label}
      onPress={() => {
        playHaptic(destructive ? 'Warning' : 'Light');
        onPress();
      }}
      destructive={destructive}
      disabled={disabled}
      busy={busy}
      busyLabel={t('settings.saving', 'Enregistrement…')}
    />
  );
}

// ─── Note d'information sous une section ─────────────────────────────

export function SettingsFootnote({ children }: { children: ReactNode }) {
  return <NativeFootnote>{children}</NativeFootnote>;
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
    gap: 16,
  },
});
