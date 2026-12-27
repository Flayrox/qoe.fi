import { View } from 'react-native';

import { NativeButton, NativeInlineMessage, NativeSheet, NativeTextField } from '@/components/ui';
import { t } from '@/lib/i18n';

import { revenueStyles as styles } from './revenue-styles';

export function RevenueCreateTierSheet({
  visible,
  bottomInset,
  creating,
  error,
  name,
  description,
  monthly,
  yearly,
  onChangeName,
  onChangeDescription,
  onChangeMonthly,
  onChangeYearly,
  onSubmit,
  onClose,
}: {
  visible: boolean;
  bottomInset: number;
  creating: boolean;
  error: string | null;
  name: string;
  description: string;
  monthly: string;
  yearly: string;
  onChangeName: (value: string) => void;
  onChangeDescription: (value: string) => void;
  onChangeMonthly: (value: string) => void;
  onChangeYearly: (value: string) => void;
  onSubmit: () => void;
  onClose: () => void;
}) {
  return (
    <NativeSheet
      visible={visible}
      onClose={onClose}
      title={t('studio.revenue_tier_new_title', 'Nouvelle formule')}
      bottomInset={bottomInset}
      cancelLabel={t('common.cancel', 'Annuler')}
      closeAccessibilityLabel={t('common.close', 'Fermer')}
    >
      <View style={styles.sheetForm}>
        {error ? <NativeInlineMessage message={error} tone="danger" /> : null}
        <NativeTextField
          label={t('studio.revenue_tier_name', 'Nom de la formule')}
          value={name}
          onChangeText={onChangeName}
          placeholder={t('studio.revenue_tier_name_placeholder', 'Soutien, Membre, Pro…')}
          maxLength={80}
          editable={!creating}
        />
        <NativeTextField
          label={t('studio.revenue_tier_description', 'Description (optionnelle)')}
          value={description}
          onChangeText={onChangeDescription}
          placeholder={t('studio.revenue_tier_description_placeholder', 'Avantages de la formule')}
          multiline
          maxLength={300}
          editable={!creating}
        />
        <NativeTextField
          label={t('studio.revenue_tier_monthly', 'Prix mensuel (€)')}
          value={monthly}
          onChangeText={onChangeMonthly}
          placeholder={t('studio.revenue_tier_price_placeholder', '5')}
          keyboardType="decimal-pad"
          editable={!creating}
        />
        <NativeTextField
          label={t('studio.revenue_tier_yearly', 'Prix annuel (€, optionnel)')}
          value={yearly}
          onChangeText={onChangeYearly}
          placeholder={t('studio.revenue_tier_year_placeholder', '50')}
          keyboardType="decimal-pad"
          editable={!creating}
        />
        <NativeButton
          label={t('studio.revenue_tier_create', 'Créer la formule')}
          onPress={onSubmit}
          loading={creating}
          fullWidth
        />
      </View>
    </NativeSheet>
  );
}
