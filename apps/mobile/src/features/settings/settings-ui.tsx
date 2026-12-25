// =====================================================================
// ⚙️ settings-ui — Kit UI des écrans Réglages
// =====================================================================
// Adaptateurs fins autour de `@qoe/ui/native` : coquille d'écran avec
// en-tête liquide, sections, rangées lien/toggle/select (ActionSheet
// mobile), rangées d'action et notes. Aucun style de rangée n'est
// redéfini ici : tout vient de la couche partagée.
// =====================================================================

import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useState, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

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
import { useTheme } from '@/hooks/use-theme';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

// ─── Coquille d'écran ────────────────────────────────────────────────

export function SettingsScreenShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const { palette } = useNativeTheme();
  return (
    <View style={{ flex: 1, backgroundColor: palette.background }}>
      <CustomSubHeader title={title} subtitle={subtitle} />
      <NativeScreen
        scroll
        edges={['bottom']}
        contentContainerStyle={{ paddingTop: 115, paddingBottom: 64, gap: 16 }}
        padded
        scrollProps={{ keyboardShouldPersistTaps: 'handled' }}
      >
        {children}
      </NativeScreen>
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
  icon,
  label,
  description,
  onPress,
  right,
  destructive,
  loading,
  disabled,
}: {
  icon: SymbolViewProps['name'];
  label: string;
  description?: string;
  onPress: () => void;
  right?: ReactNode;
  destructive?: boolean;
  loading?: boolean;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <NativeListRow
      icon={
        <SymbolView
          name={icon}
          size={18}
          tintColor={destructive ? theme.destructive : theme.primary}
          weight="medium"
        />
      }
      label={label}
      description={description}
      onPress={onPress}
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
      onValueChange={onChange}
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
      icon: {
        ios: option.value === value ? 'checkmark.circle.fill' : 'circle',
        android: option.value === value ? 'check_circle' : 'radio_button_unchecked',
        web: option.value === value ? 'check_circle' : 'radio_button_unchecked',
      },
      onPress: () => {
        setOpen(false);
        if (option.value !== value) onChange(option.value);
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
      onPress={onPress}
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
