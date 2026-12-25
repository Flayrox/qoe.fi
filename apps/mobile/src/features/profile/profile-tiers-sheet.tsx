// =====================================================================
// 💳 ProfileTiersSheet — Formules payantes en NativeSheet
// =====================================================================
// Remplace l'ancienne grosse carte inline qui poussait les pensées hors
// écran. Ouvert depuis la pilule « S'abonner » du profil.
// =====================================================================

import { getI18n } from '@qoe/i18n/core';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  NATIVE_RADII,
  NativeButton,
  NativeInlineMessage,
  NativeSheet,
  NativeText,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { formatTierPrice } from '@/features/profile/profile-helpers';
import { t } from '@/lib/i18n';

export interface ProfileTierItem {
  id: string;
  name: string;
  description?: string | null;
  monthlyPriceCents: number;
  yearlyPriceCents?: number | null;
}

export function ProfileTiersSheet({
  visible,
  publicationName,
  tiers,
  subscribingKey,
  error,
  onSubscribe,
  onClose,
}: {
  visible: boolean;
  publicationName: string;
  tiers: readonly ProfileTierItem[];
  subscribingKey: string | null;
  error: string | null;
  onSubscribe: (tierId: string, interval: 'month' | 'year') => void;
  onClose: () => void;
}) {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const locale = getI18n().locale || 'fr';

  return (
    <NativeSheet
      visible={visible}
      onClose={onClose}
      title={t('profile.subscribe_sheet_title', 'S’abonner à {name}', { name: publicationName })}
      subtitle={t(
        'profile.subscribe_sheet_subtitle',
        'Soutenez directement cette publication et accédez aux contenus réservés.'
      )}
      bottomInset={insets.bottom}
      cancelLabel={t('common.cancel', 'Annuler')}
      closeAccessibilityLabel={t('common.close', 'Fermer')}
    >
      <View style={styles.content}>
        {error ? <NativeInlineMessage message={error} tone="danger" /> : null}

        {tiers.map((tier) => {
          const monthlyPrice = formatTierPrice(tier.monthlyPriceCents, locale);
          const yearlyPrice = tier.yearlyPriceCents
            ? formatTierPrice(tier.yearlyPriceCents, locale)
            : null;
          const monthKey = `${tier.id}:month`;
          const yearKey = `${tier.id}:year`;

          return (
            <View
              key={tier.id}
              style={[
                styles.tierCard,
                {
                  backgroundColor: palette.card,
                  borderColor: palette.border,
                },
              ]}
            >
              <View style={styles.tierHeader}>
                <NativeText variant="bodyStrong">{tier.name}</NativeText>
                {tier.description ? (
                  <NativeText variant="caption" tone="secondary">
                    {tier.description}
                  </NativeText>
                ) : null}
              </View>

              <View style={styles.tierActions}>
                <NativeButton
                  label={t('profile.subscribe_monthly', '{price} / mois', {
                    price: monthlyPrice,
                  })}
                  onPress={() => onSubscribe(tier.id, 'month')}
                  loading={subscribingKey === monthKey}
                  disabled={subscribingKey !== null && subscribingKey !== monthKey}
                  variant="primary"
                  size="sm"
                  style={styles.tierButton}
                />
                {yearlyPrice ? (
                  <NativeButton
                    label={t('profile.subscribe_yearly', '{price} / an', {
                      price: yearlyPrice,
                    })}
                    onPress={() => onSubscribe(tier.id, 'year')}
                    loading={subscribingKey === yearKey}
                    disabled={subscribingKey !== null && subscribingKey !== yearKey}
                    variant="outline"
                    size="sm"
                    style={styles.tierButton}
                  />
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
    </NativeSheet>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: Spacing.two,
    paddingBottom: Spacing.one,
  },
  tierCard: {
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  tierHeader: {
    gap: 2,
  },
  tierActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  tierButton: {
    flexGrow: 1,
  },
});
