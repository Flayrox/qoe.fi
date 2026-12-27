import type { StudioArticle } from '@qoe/sdk/mobile';
import { Check, FileText } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import {
  NativeEmptyState,
  NativeErrorState,
  NativeLoadingState,
  NativeSheet,
  NativeText,
  useNativeTheme,
} from '@/components/ui';
import { t } from '@/lib/i18n';

import { formatStudioRelative } from '../studio-format';

import { translateStyles as styles } from './translate-styles';

export function TranslateArticlePickerSheet({
  visible,
  bottomInset,
  articles,
  selectedArticleId,
  isPending,
  isError,
  onRetry,
  onSelect,
  onClose,
}: {
  visible: boolean;
  bottomInset: number;
  articles: StudioArticle[];
  selectedArticleId?: string;
  isPending: boolean;
  isError: boolean;
  onRetry: () => void;
  onSelect: (article: StudioArticle) => void;
  onClose: () => void;
}) {
  const { palette } = useNativeTheme();

  return (
    <NativeSheet
      visible={visible}
      onClose={onClose}
      title={t('studio.translate_pick_article', 'Choisir un article')}
      subtitle={t('studio.translate_pick_subtitle', 'Publiés et brouillons de la publication')}
      bottomInset={bottomInset}
      cancelLabel={t('common.cancel', 'Annuler')}
      closeAccessibilityLabel={t('common.close', 'Fermer')}
      showCancel
    >
      {isPending ? (
        <NativeLoadingState label={t('studio.loading_articles', 'Chargement des articles…')} />
      ) : isError ? (
        <NativeErrorState
          message={t('studio.error_articles', 'Impossible de charger vos articles.')}
          onRetry={onRetry}
          retryLabel={t('common.retry', 'Réessayer')}
        />
      ) : articles.length === 0 ? (
        <NativeEmptyState
          compact
          icon={<FileText size={24} color={palette.textSecondary} strokeWidth={1.85} />}
          title={t('studio.articles_empty_title', 'Aucun article')}
          message={t(
            'studio.translate_articles_empty',
            'Écrivez un article ou basculez en mode Texte libre.'
          )}
        />
      ) : (
        <ScrollView style={styles.pickerScroll} showsVerticalScrollIndicator={false}>
          <View
            style={[
              styles.pickerList,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
          >
            {articles.map((article, index) => {
              const isSelected = selectedArticleId === article.id;
              return (
                <Pressable
                  key={article.id}
                  onPress={() => onSelect(article)}
                  style={({ pressed }) => [
                    styles.pickerRow,
                    index > 0
                      ? {
                          borderTopWidth: StyleSheet.hairlineWidth,
                          borderTopColor: palette.border,
                        }
                      : null,
                    pressed ? { backgroundColor: palette.surfaceSelected } : null,
                  ]}
                >
                  <View style={styles.pickerInfo}>
                    <NativeText variant="callout" numberOfLines={2}>
                      {article.title || t('studio.untitled', 'Sans titre')}
                    </NativeText>
                    <NativeText variant="caption" tone="tertiary" tabularNums>
                      {`${article.published ? t('studio.status_published', 'Publié') : t('studio.status_draft', 'Brouillon')} · ${formatStudioRelative(article.updatedAt || article.createdAt)}`}
                    </NativeText>
                  </View>
                  {isSelected ? (
                    <Check size={18} color={palette.primary} strokeWidth={2.4} />
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      )}
    </NativeSheet>
  );
}
