import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Crown, Timer } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Avatar } from '@/components/thought/avatar';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';
import { formatDate } from '@qoe/formatters';
import type { FeedArticle } from '@qoe/sdk/mobile';

// =====================================================================
// 🗞️ ArticleCard — Carte d'article du feed mobile (port de
//    apps/core/.../ArticleCard.tsx — l'« écran principal » web)
// =====================================================================
// Même design que le web : image de couverture (logo de la publication en
// fallback), barre auteur (avatar + nom + date) superposée, titre, extrait,
// pied (catégorie · temps de lecture · premium · signet). Tap → article.
// =====================================================================

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>?/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function ArticleCard({ article }: { article: FeedArticle }) {
  const theme = useTheme();

  const publisherName = article.publisher?.name || 'qoefi';
  const authorName = article.author?.name || publisherName;
  const handle = article.author?.username || article.publisher?.slug || 'qoefi';
  const coverImage = article.publisher?.logoUrl || article.author?.logoUrl || null;
  const excerpt = stripHtml(article.content || '').slice(0, 140);
  const date = formatDate(article.createdAt, { day: 'numeric', month: 'short' }, 'fr-FR');

  const openArticle = () => {
    router.push({
      pathname: '/article/[slug]',
      params: { slug: article.slug, publisherId: article.publisherId },
    });
  };

  const openProfile = () => {
    if (!handle) return;
    router.push({ pathname: '/user/[username]', params: { username: handle } });
  };

  return (
    <ThemedView type="card" style={[styles.card, { borderColor: theme.border }]}>
      {/* Image de couverture + barre auteur superposée */}
      <View style={[styles.coverWrap, { backgroundColor: theme.backgroundSelected }]}>
        {coverImage ? (
          <Image
            source={{ uri: coverImage }}
            style={styles.cover}
            contentFit="cover"
            transition={200}
          />
        ) : null}
        <View style={styles.coverScrim} />

        <View style={styles.coverBar}>
          <Pressable onPress={openProfile} hitSlop={6}>
            <Avatar
              user={{ name: authorName, username: handle, logoUrl: coverImage }}
              size="sm"
              showCertified={article.author?.isCertified}
            />
          </Pressable>
          <Pressable onPress={openProfile} style={styles.coverMeta}>
            <ThemedText numberOfLines={1} style={styles.coverName}>
              {authorName}
            </ThemedText>
            <ThemedText type="small" numberOfLines={1} style={styles.coverHandle}>
              · {date}
            </ThemedText>
          </Pressable>
          {article.isPremium ? <Crown size={15} color="#ffffff" fill="#ffffff" /> : null}
        </View>
      </View>

      {/* Titre + extrait (tap → article) */}
      <Pressable onPress={openArticle} style={styles.body}>
        <ThemedText style={styles.title} numberOfLines={2}>
          {article.title}
        </ThemedText>
        {excerpt ? (
          <ThemedText type="small" numberOfLines={2} style={styles.excerpt}>
            {excerpt}
          </ThemedText>
        ) : null}
      </Pressable>

      {/* Pied : catégorie · lecture · signet */}
      <View style={[styles.footer, { borderTopColor: theme.border }]}>
        <View style={styles.footerLeft}>
          {article.category?.name ? (
            <ThemedText type="small" numberOfLines={1} style={styles.category}>
              {article.category.name}
            </ThemedText>
          ) : null}
          {article.readingTime > 0 ? (
            <View style={styles.footerMeta}>
              <Timer size={12} color={theme.textSecondary} />
              <ThemedText type="small" numberOfLines={1} style={{ color: theme.textSecondary }}>
                {article.readingTime} {t('article.min_read', 'min')}
              </ThemedText>
            </View>
          ) : null}
        </View>
        <Pressable onPress={openArticle} hitSlop={8}>
          <ThemedText type="smallBold" style={{ color: theme.primary }}>
            {t('article.read', 'Lire')} →
          </ThemedText>
        </Pressable>
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Spacing.three,
    overflow: 'hidden',
    marginHorizontal: Spacing.three,
    marginBottom: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
  },
  coverWrap: {
    height: 160,
    justifyContent: 'flex-end',
  },
  cover: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  coverScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  coverBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  coverMeta: {
    flex: 1,
    minWidth: 0,
  },
  coverName: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  coverHandle: {
    color: 'rgba(255,255,255,0.8)',
  },
  footerMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  body: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    gap: Spacing.one,
  },
  title: {
    fontSize: 20,
    lineHeight: 24,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  excerpt: {
    color: 'rgba(0,0,0,0.55)',
    lineHeight: 18,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    marginHorizontal: Spacing.three,
    marginTop: Spacing.two,
    paddingVertical: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    flexShrink: 1,
  },
  category: {
    fontWeight: '600',
    flexShrink: 1,
  },
});
