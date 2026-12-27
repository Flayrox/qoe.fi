import { View } from 'react-native';

import {
  NativeButton,
  NativeCard,
  NativeSelectRow,
  NativeSheet,
  NativeText,
  NativeTextField,
  useNativeTheme,
} from '@/components/ui';
import { t } from '@/lib/i18n';

import {
  ACCENT_SWATCHES,
  FONT_OPTIONS,
  LAYOUT_OPTIONS,
  THEME_OPTIONS,
  fontLabel,
  layoutLabel,
  themeLabel,
  type SettingsForm,
  type ThemePicker,
} from './settings-helpers';
import { styles } from './settings-styles';

type SettingsThemeSectionProps = {
  form: SettingsForm;
  saving: boolean;
  onUpdate: <K extends keyof SettingsForm>(key: K, value: SettingsForm[K]) => void;
  onOpenPicker: (picker: Exclude<ThemePicker, null>) => void;
};

export function SettingsThemeSection({
  form,
  saving,
  onUpdate,
  onOpenPicker,
}: SettingsThemeSectionProps) {
  const { palette } = useNativeTheme();

  return (
    <NativeCard variant="outlined" padding="md" style={styles.formCard}>
      <NativeText variant="heading">
        {t('studio.settings_theme_title', 'Thème avancé du site')}
      </NativeText>
      <NativeTextField
        label={t('studio.settings_accent', 'Couleur d’accent (hex)')}
        description={t(
          'studio.settings_accent_help',
          'Format #RRGGBB, #RGB ou #RRGGBBAA. Vide = couleur par défaut.'
        )}
        value={form.accentColor}
        onChangeText={(value) => onUpdate('accentColor', value)}
        placeholder={ACCENT_SWATCHES[0].hex}
        autoCapitalize="characters"
        autoCorrect={false}
        editable={!saving}
      />
      <View style={styles.swatchRow}>
        <View
          accessibilityLabel={t('studio.settings_accent_preview', 'Aperçu de la couleur d’accent')}
          style={[
            styles.swatchPreview,
            {
              backgroundColor: /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(
                form.accentColor.trim()
              )
                ? form.accentColor.trim()
                : palette.backgroundElement,
              borderColor: palette.border,
            },
          ]}
        />
        {ACCENT_SWATCHES.map((swatch) => (
          <NativeButton
            key={swatch.hex}
            label={t(swatch.key, swatch.fallback)}
            accessibilityLabel={t('studio.settings_accent_swatch', 'Couleur {name}', {
              name: t(swatch.key, swatch.fallback),
            })}
            size="sm"
            variant="outline"
            onPress={() => onUpdate('accentColor', swatch.hex)}
            disabled={saving}
          />
        ))}
      </View>
      <NativeSelectRow
        label={t('studio.settings_font_family', 'Police')}
        description={t('studio.settings_font_family_help', 'Police utilisée sur le site public.')}
        valueLabel={fontLabel(form.fontFamily || 'sans')}
        onPress={() => onOpenPicker('font')}
        disabled={saving}
      />
      <NativeSelectRow
        label={t('studio.settings_layout_style', 'Mise en page')}
        description={t(
          'studio.settings_layout_style_help',
          'Disposition générale des pages du site.'
        )}
        valueLabel={layoutLabel(form.layoutStyle)}
        onPress={() => onOpenPicker('layout')}
        disabled={saving}
      />
      <NativeSelectRow
        label={t('studio.settings_theme_mode', 'Mode de thème')}
        description={t(
          'studio.settings_theme_mode_help',
          'Clair, sombre ou selon les préférences du visiteur.'
        )}
        valueLabel={themeLabel(form.themeMode || 'system')}
        onPress={() => onOpenPicker('theme')}
        disabled={saving}
      />
      <NativeTextField
        label={t('studio.settings_header_image', 'Image d’en-tête (URL)')}
        description={t(
          'studio.settings_header_image_help',
          'URL http(s) de l’image affichée en haut du site. Vide = aucune image.'
        )}
        value={form.headerImageUrl}
        onChangeText={(value) => onUpdate('headerImageUrl', value)}
        placeholder="https://…"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        editable={!saving}
      />
    </NativeCard>
  );
}

export function SettingsThemePickerSheet({
  themePicker,
  onClose,
  onSelect,
}: {
  themePicker: ThemePicker;
  onClose: () => void;
  onSelect: <K extends keyof SettingsForm>(key: K, value: SettingsForm[K]) => void;
}) {
  return (
    <NativeSheet
      visible={themePicker !== null}
      title={
        themePicker === 'font'
          ? t('studio.settings_font_family', 'Police')
          : themePicker === 'layout'
            ? t('studio.settings_layout_style', 'Mise en page')
            : t('studio.settings_theme_mode', 'Mode de thème')
      }
      onClose={onClose}
      cancelLabel={t('common.cancel', 'Annuler')}
      closeAccessibilityLabel={t('common.close', 'Fermer')}
      groups={[
        {
          items:
            themePicker === 'font'
              ? FONT_OPTIONS.map((option) => ({
                  key: option.id,
                  label: option.label,
                  onPress: () => {
                    onSelect('fontFamily', option.id);
                    onClose();
                  },
                }))
              : themePicker === 'layout'
                ? LAYOUT_OPTIONS.map((option) => ({
                    key: option.id,
                    label: t(option.labelKey, option.fallback),
                    onPress: () => {
                      onSelect('layoutStyle', option.id);
                      onClose();
                    },
                  }))
                : THEME_OPTIONS.map((option) => ({
                    key: option.id,
                    label: t(option.labelKey, option.fallback),
                    onPress: () => {
                      onSelect('themeMode', option.id);
                      onClose();
                    },
                  })),
        },
      ]}
    />
  );
}
