// =====================================================================
// 📰 QuotedArticleCard — Carte « article cité » du feed (tokens v2)
// =====================================================================

import { router } from 'expo-router';
import { ArrowUpRight, Crown } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { NATIVE_RADII, NativeText, useNativeTheme } from '@/components/ui';
import { t } from '@/lib/i18n';
import type { NormalizedQuotedArticle } from './normalize';

export function QuotedArticleCard({ article }: { article: NormalizedQuotedArticle | null }) {
  const { palette } = useNativeTheme();
  if (!article) return null;

  const domain = article.publisher?.subdomain || article.publisher?.customDomain;
  const displayDomain = (domain || article.publisher?.slug || 'qoefi').replace(/^https?:\/\//, '');
  const context = article.quoteContext;

  const openArticle = () => {
    const params: {
      slug: string;
      publisherId: string;
      hlStart?: string;
      hlEnd?: string;
      hlSha?: string;
    } = {
      slug: article.slug,
      publisherId: article.publisher.id,
    };
    if (context && typeof context.start === 'number' && typeof context.end === 'number') {
      params.hlStart = String(context.start);
      params.hlEnd = String(context.end);
      params.hlSha = context.sha;
    }
    router.push({ pathname: '/article/[slug]', params });
  };

  return (
    <Pressable
      onPress={openArticle}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.card,
        {
          borderColor: palette.border,
          backgroundColor: palette.surfaceElevated,
        },
        pressed ? { opacity: 0.74 } : null,
      ]}
    >
      {/* Liseré latéral discret */}
      <View style={[styles.accent, { backgroundColor: palette.primary }]} />

      {/* Domaine + type + premium */}
      <View style={styles.headerRow}>
        <NativeText variant="caption" numberOfLines={1} style={styles.domain}>
          {displayDomain}
        </NativeText>
        <NativeText variant="caption" tone="secondary">
          · {t('quote.article', 'Article')}
        </NativeText>
        {article.isPremium ? (
          <View style={[styles.premiumBadge, { backgroundColor: palette.primarySoft }]}>
            <Crown size={10} color={palette.primary} strokeWidth={2.2} />
            <NativeText variant="micro" tone="brand" scale={false}>
              {t('quote.premium', 'Premium')}
            </NativeText>
          </View>
        ) : null}
        <View style={styles.spacer} />
        <ArrowUpRight size={14} color={palette.textSecondary} strokeWidth={2} />
      </View>

      {/* Titre éditorial Newsreader */}
      <NativeText variant="editorialSubtitle" numberOfLines={2}>
        {article.title}
      </NativeText>

      {/* Passage cité (contexte serveur) */}
      {context?.highlight ? (
        <View style={[styles.quote, { borderLeftColor: palette.primary }]}>
          <NativeText variant="caption" numberOfLines={4} style={styles.quoteText}>
            {context.before ? (
              <NativeText variant="caption" tone="secondary">
                {context.before}{' '}
              </NativeText>
            ) : null}
            <NativeText variant="caption" tone="brand" style={styles.highlight}>
              {context.highlight}
            </NativeText>
            {context.after ? (
              <NativeText variant="caption" tone="secondary">
                {' '}
                {context.after}
              </NativeText>
            ) : null}
          </NativeText>
        </View>
      ) : null}

      {/* Footer */}
      <View style={[styles.footerRow, { borderTopColor: palette.border }]}>
        <NativeText variant="caption" tone="secondary" numberOfLines={1} style={styles.byText}>
          {t('quote.by', 'Par')}{' '}
          <NativeText variant="caption" style={styles.authorName}>
            {article.author?.name || article.author?.username || t('quote.author', 'Auteur')}
          </NativeText>
        </NativeText>
        <NativeText variant="caption" tone="brand" style={styles.readLink}>
          {t('quote.read_article', "Lire l'article")}
        </NativeText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 11,
    marginTop: 8,
    gap: 6,
    overflow: 'hidden',
    position: 'relative',
  },
  accent: {
    position: 'absolute',
    top: 10,
    bottom: 10,
    left: 0,
    width: 3,
    borderTopRightRadius: 2,
    borderBottomRightRadius: 2,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  domain: {
    maxWidth: '55%',
    fontWeight: '600',
  },
  premiumBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: NATIVE_RADII.pill,
    borderCurve: 'continuous',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  spacer: {
    flex: 1,
  },
  quote: {
    borderLeftWidth: 2,
    paddingLeft: 8,
    paddingVertical: 1,
  },
  quoteText: {
    lineHeight: 18,
  },
  highlight: {
    fontWeight: '600',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  byText: {
    flexShrink: 1,
  },
  authorName: {
    fontWeight: '600',
  },
  readLink: {
    fontWeight: '600',
    flexShrink: 0,
  },
});
