// =====================================================================
// 🌍 Route /settings/language — Langue de l'application (persistée)
// =====================================================================
// Choix local (AsyncStorage via LanguagePreferenceProvider) appliqué
// immédiatement au singleton Lingui — les autres écrans re-traduisent
// au prochain rendu.
// =====================================================================

import { View } from 'react-native';
import { SymbolView } from 'expo-symbols';

import { NativeListRow, NativeListSeparator, useNativeTheme } from '@/components/ui';
import { useAppLanguage, type AppLanguage } from '@/context/language-provider';
import { SettingsScreenShell, SettingsSection } from '@/features/settings/settings-ui';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

const languages: { value: AppLanguage; label: string; native: string }[] = [
  { value: 'fr', label: t('settings.lang_fr', 'Français'), native: 'Français' },
  { value: 'en', label: t('settings.lang_en', 'Anglais'), native: 'English' },
];

export default function LanguageSettingsRoute() {
  const { palette } = useNativeTheme();
  const { language, setLanguage } = useAppLanguage();

  return (
    <SettingsScreenShell
      title={t('settings.language', 'Langue')}
      subtitle={t('settings.language_subtitle', 'Langue de l’application')}
    >
      <SettingsSection title={t('settings.language_choice', 'Langue')}>
        <View>
          {languages.map((lang, index) => {
            const selected = language === lang.value;
            return (
              <View key={lang.value}>
                {index > 0 ? <NativeListSeparator /> : null}
                <NativeListRow
                  label={lang.native}
                  description={lang.label}
                  selected={selected}
                  showChevron={false}
                  onPress={() => {
                    if (selected) return;
                    playHaptic('Light');
                    setLanguage(lang.value);
                  }}
                  right={
                    selected ? (
                      <SymbolView
                        name={{
                          ios: 'checkmark.circle.fill',
                          android: 'check_circle',
                          web: 'check_circle',
                        }}
                        size={22}
                        tintColor={palette.primary}
                        weight="medium"
                      />
                    ) : undefined
                  }
                />
              </View>
            );
          })}
        </View>
      </SettingsSection>
    </SettingsScreenShell>
  );
}
