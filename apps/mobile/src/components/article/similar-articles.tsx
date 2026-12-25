import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Sparkles, Timer } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  NATIVE_RADII,
  NATIVE_SPACING,
  NativeDivider,
  NativeText,
  useNativeTheme,
} from '@/components/ui';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { feedKeys, type SimilarArticle } from '@qoe/sdk/mobile';

// =====================================================================
// 🧠 SimilarArticles — « À lire aussi » (recommandations sémantiques)
// =====================================================================
// GET /v1/articles/{id}/similar (pgvector). Surface 100 % opaque,
// typographie éditoriale Newsreader, zéro hex / zéro legacy.
// =====================================================================

export function SimilarArticles({ articleId }: { articleId: string }) {
  const { palette } = useNativeTheme();

  const { data, isPending } = useQuery({
    queryKey: [...feedKeys.all, 'similar', articleId],
    queryFn: async () => {
      const res = await apiClient.getSimilarArticles(articleId, 5);
      if (!res.ok) throw new Error(res.error);
      return res.data.items;
    },
    retry: 1,
  });

  const items: SimilarArticle[] = data ?? [];
  if (isPending || items.length === 0) return null;

  return (
    <View style={styles.wrap}>
      <NativeDivider />
      <View style={styles.titleRow}>
        <Sparkles size={15} color={palette.primary} strokeWidth={1.9} />
        <NativeText variant="subheading">{t('article.similar', 'À lire aussi')}</NativeText>
        <NativeText variant="caption" tone="tertiary">
          · {t('article.similar_ai', 'recommandé par IA')}
        </NativeText>
      </View>

      <View style={styles.list}>
        {items.map((item) => {
          const publisher = item.publisherName || item.authorName || 'qoefi';
          return (
            <Pressable
              key={item.id}
              onPress={() => {
                playHaptic('Light');
                router.push({
                  pathname: '/article/[slug]',
                  params: { slug: item.slug, publisherId: item.publisherId },
                });
              }}
              android_ripple={{ color: palette.scrim, borderless: false }}
              accessibilityRole="button"
              accessibilityLabel={item.title}
              style={({ pressed }) => [
                styles.card,
                {
                  borderColor: palette.border,
                  backgroundColor: pressed ? palette.surfaceSelected : palette.card,
                },
              ]}
            >
              <NativeText variant="editorialTitle" numberOfLines={2} style={styles.cardTitle}>
                {item.title}
              </NativeText>
              <View style={styles.cardMeta}>
                <NativeText
                  variant="caption"
                  tone="secondary"
                  numberOfLines={1}
                  style={styles.cardSource}
                >
                  {publisher}
                </NativeText>
                <View style={styles.metaItem}>
                  <Timer size={12} color={palette.textTertiary} strokeWidth={1.85} />
                  <NativeText variant="caption" tone="tertiary" tabularNums>
                    {item.readingTime} {t('article.min_read', 'min')}
                  </NativeText>
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: NATIVE_SPACING.lg,
    gap: NATIVE_SPACING.gutter,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  list: {
    gap: NATIVE_SPACING.sm,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  card: {
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: NATIVE_SPACING.md,
    paddingVertical: NATIVE_SPACING.gutter,
    gap: 6,
  },
  cardTitle: {
    fontSize: 17,
    lineHeight: 23,
  },
  cardMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: NATIVE_SPACING.sm,
  },
  cardSource: {
    flexShrink: 1,
  },
});
