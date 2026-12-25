// =====================================================================
// 🎛️ ExploreFiltersSheet — feuille de filtres Liquid Glass (NativeSheet)
// =====================================================================
// Regroupe tous les filtres Explorer dans une seule feuille propre :
// Tri, Langues, Catégories, Période pensées, Tag uniquement, Certifiés
// uniquement et Réinitialiser. 100 % Lucide, 0 hex brut.
// =====================================================================

import type { StudioSearchCategory } from '@qoe/sdk/mobile';
import { BadgeCheck, Hash } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import {
  NativeButton,
  NativeFilterChip,
  NativeSheet,
  NativeText,
  useNativeTheme,
} from '@/components/ui';
import { t } from '@/lib/i18n';
import { playHaptic } from '@/lib/haptics';

import {
  ARTICLE_LANGUAGES,
  ARTICLE_SORTS,
  THOUGHT_PERIODS,
  countActiveFilters,
  type ExploreFilters,
  type SearchTab,
} from './explore-helpers';

export interface ExploreFiltersSheetProps {
  visible: boolean;
  onClose: () => void;
  activeTab: SearchTab;
  hasQueryTag: boolean;
  filters: ExploreFilters;
  categories: readonly StudioSearchCategory[];
  bottomInset?: number;
  onChange: (next: ExploreFilters) => void;
  onReset: () => void;
}

export function ExploreFiltersSheet({
  visible,
  onClose,
  activeTab,
  hasQueryTag,
  filters,
  categories,
  bottomInset = 16,
  onChange,
  onReset,
}: ExploreFiltersSheetProps) {
  const { palette } = useNativeTheme();
  const totalActive = countActiveFilters(filters, { hasQueryTag });

  const update = (patch: Partial<ExploreFilters>) => {
    playHaptic('Selection');
    onChange({ ...filters, ...patch });
  };

  const renderArticlesSection = () => (
    <View style={styles.section}>
      <NativeText variant="overline" tone="secondary">
        {t('explore.filters_sort', 'Tri des articles').toLocaleUpperCase()}
      </NativeText>
      <View style={styles.chipWrap}>
        {ARTICLE_SORTS.map((option) => {
          const label = t(option.labelKey, option.label);
          return (
            <NativeFilterChip
              key={option.value}
              label={label}
              selected={filters.articleSort === option.value}
              onPress={() => update({ articleSort: option.value })}
              accessibilityLabel={label}
            />
          );
        })}
      </View>

      <NativeText variant="overline" tone="secondary" style={styles.subLabel}>
        {t('explore.filters_language', 'Langues').toLocaleUpperCase()}
      </NativeText>
      <View style={styles.chipWrap}>
        <NativeFilterChip
          label={t('explore.lang_all', 'Toutes')}
          selected={filters.articleLanguage === ''}
          onPress={() => update({ articleLanguage: '' })}
          accessibilityLabel={t('explore.lang_all', 'Toutes les langues')}
        />
        {ARTICLE_LANGUAGES.map((language) => {
          const label = t(language.labelKey, language.label);
          return (
            <NativeFilterChip
              key={language.code}
              label={label}
              selected={filters.articleLanguage === language.code}
              onPress={() => update({ articleLanguage: language.code })}
              accessibilityLabel={label}
            />
          );
        })}
      </View>

      {categories.length > 0 ? (
        <>
          <NativeText variant="overline" tone="secondary" style={styles.subLabel}>
            {t('explore.filters_categories', 'Catégories').toLocaleUpperCase()}
          </NativeText>
          <View style={styles.chipWrap}>
            <NativeFilterChip
              label={t('explore.category_all', 'Toutes')}
              selected={filters.articleCategoryId === ''}
              onPress={() => update({ articleCategoryId: '' })}
              accessibilityLabel={t('explore.category_all', 'Toutes les catégories')}
            />
            {categories.map((category) => (
              <NativeFilterChip
                key={category.id}
                label={category.name}
                selected={filters.articleCategoryId === category.id}
                onPress={() => update({ articleCategoryId: category.id })}
                accessibilityLabel={t('explore.category_filter_label', 'Filtrer par {category}', {
                  category: category.name,
                })}
              />
            ))}
          </View>
        </>
      ) : null}
    </View>
  );

  const renderThoughtsSection = () => (
    <View style={styles.section}>
      <NativeText variant="overline" tone="secondary">
        {t('explore.filters_period', 'Période des pensées').toLocaleUpperCase()}
      </NativeText>
      <View style={styles.chipWrap}>
        {THOUGHT_PERIODS.map((period) => {
          const label = t(period.labelKey, period.label);
          return (
            <NativeFilterChip
              key={period.value}
              label={label}
              selected={filters.thoughtSince === period.value}
              onPress={() => update({ thoughtSince: period.value })}
              accessibilityLabel={label}
            />
          );
        })}
      </View>
      <View style={styles.chipWrap}>
        <NativeFilterChip
          label={t('explore.filter_tag_only', 'Tag uniquement')}
          selected={filters.tagOnly && hasQueryTag}
          disabled={!hasQueryTag}
          icon={
            <Hash
              size={14}
              color={filters.tagOnly && hasQueryTag ? palette.background : palette.textSecondary}
              strokeWidth={2}
            />
          }
          onPress={() => update({ tagOnly: !filters.tagOnly })}
          accessibilityLabel={t('explore.filter_tag_only', 'Tag uniquement')}
        />
      </View>
      {!hasQueryTag ? (
        <NativeText variant="caption" tone="tertiary">
          {t(
            'explore.filter_tag_hint',
            'Ajoutez « # » devant votre recherche pour filtrer par tag.'
          )}
        </NativeText>
      ) : null}
    </View>
  );

  const renderUsersSection = () => (
    <View style={styles.section}>
      <NativeText variant="overline" tone="secondary">
        {t('explore.filters_accounts', 'Comptes').toLocaleUpperCase()}
      </NativeText>
      <View style={styles.chipWrap}>
        <NativeFilterChip
          label={t('explore.filter_verified', 'Certifiés uniquement')}
          selected={filters.usersVerified}
          icon={
            <BadgeCheck
              size={14}
              color={filters.usersVerified ? palette.background : palette.textSecondary}
              strokeWidth={2}
            />
          }
          onPress={() => update({ usersVerified: !filters.usersVerified })}
          accessibilityLabel={t('explore.filter_verified', 'Certifiés uniquement')}
        />
      </View>
    </View>
  );

  const sections =
    activeTab === 'thoughts'
      ? [renderThoughtsSection, renderArticlesSection, renderUsersSection]
      : activeTab === 'users'
        ? [renderUsersSection, renderArticlesSection, renderThoughtsSection]
        : [renderArticlesSection, renderThoughtsSection, renderUsersSection];

  return (
    <NativeSheet
      visible={visible}
      onClose={onClose}
      title={t('explore.filters_title', 'Filtres')}
      closeAccessibilityLabel={t('common.close', 'Fermer')}
      bottomInset={bottomInset}
    >
      <View style={styles.body}>
        {sections.map((renderSection, index) => (
          <View
            key={`sec-${index}`}
            style={[
              index > 0 ? styles.sectionDivider : null,
              index > 0 ? { borderTopColor: palette.border } : null,
            ]}
          >
            {renderSection()}
          </View>
        ))}

        <View style={[styles.footer, { borderTopColor: palette.border }]}>
          <NativeButton
            label={t('explore.filters_reset', 'Réinitialiser')}
            variant="ghost"
            size="sm"
            disabled={totalActive === 0}
            onPress={() => {
              playHaptic('Light');
              onReset();
            }}
            accessibilityLabel={t('explore.filters_reset', 'Réinitialiser')}
          />
          <NativeButton
            label={t('explore.filters_apply', 'Appliquer')}
            variant="primary"
            size="sm"
            onPress={() => {
              playHaptic('Light');
              onClose();
            }}
            accessibilityLabel={t('explore.filters_apply', 'Appliquer')}
          />
        </View>
      </View>
    </NativeSheet>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: 14,
    paddingHorizontal: 4,
    paddingBottom: 4,
  },
  section: {
    gap: 8,
  },
  subLabel: {
    marginTop: 6,
  },
  sectionDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
    marginTop: 2,
  },
});
