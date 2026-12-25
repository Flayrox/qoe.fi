// =====================================================================
// 🗞️ ArticleCard — Carte d'article du feed mobile (design unifié)
// =====================================================================
// Couverture (image d'article ou repli de marque), byline avec l'identité
// partagée (avatar + nom + badge vérifié + handle), titre, extrait et pied
// méta. Tap → article, byline → profil.
// =====================================================================

import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { ArrowUpRight, Crown, Timer } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { LogoSymbol } from '@qoe/brand/native';
import {
  NativeAvatar,
  NativeCard,
  NativeText,
  NativeUserHandle,
  useNativeTheme,
} from '@/components/ui';
import { t } from '@/lib/i18n';
import { formatDate } from '@qoe/formatters';
import type { FeedArticle } from '@qoe/sdk/mobile';

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>?/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function ArticleCard({ article }: { article: FeedArticle }) {
  const { palette } = useNativeTheme();

  const publisherName = article.publisher?.name || 'qoefi';
  const authorName = article.author?.name || publisherName;
  const handle = article.author?.username || article.publisher?.slug || 'qoefi';
  const coverImage = article.imageUrl || null;
  const excerpt = stripHtml(article.content || '').slice(0, 150);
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
    <NativeCard variant="outlined" padding="none" style={styles.card}>
      {/* ─── Couverture + byline superposée ─── */}
      <View style={[styles.coverWrap, { backgroundColor: palette.backgroundElement }]}>
        <Pressable
          onPress={openArticle}
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel={article.title}
        >
          {coverImage ? (
            <Image
              source={{ uri: coverImage }}
              style={styles.cover}
              contentFit="cover"
              transition={200}
            />
          ) : (
            <LinearGradient
              colors={[palette.primarySoft, palette.backgroundElement]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.coverFallback}
            >
              <LogoSymbol size={40} color={palette.primary} />
            </LinearGradient>
          )}
        </Pressable>
        <LinearGradient
          colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.72)']}
          style={styles.coverScrim}
          pointerEvents="none"
        />

        <View style={styles.coverBar} pointerEvents="box-none">
          <Pressable
            onPress={openProfile}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={authorName}
          >
            <NativeAvatar
              user={{
                name: authorName,
                username: handle,
                logoUrl: article.author?.logoUrl || article.publisher?.logoUrl,
                type: article.author?.type ?? article.publisher?.type,
              }}
              size="sm"
              sizeNumber={34}
            />
          </Pressable>
          <NativeUserHandle
            user={{
              name: authorName,
              username: article.author?.username ?? article.publisher?.subdomain ?? handle,
              isCertified: article.author?.isCertified,
              type: article.author?.type,
            }}
            size="sm"
            handle="inline"
            numberOfLines={1}
            onPress={openProfile}
            style={styles.coverIdentity}
            nameStyle={styles.coverName}
            handleStyle={styles.coverHandle}
          />
          {article.isPremium ? (
            <View style={styles.premiumPill}>
              <Crown size={12} color="#ffffff" fill="#ffffff" />
              <NativeText variant="micro" scale={false} color="#ffffff" style={{ fontSize: 10 }}>
                {t('article.premium_short', 'Premium')}
              </NativeText>
            </View>
          ) : null}
        </View>
      </View>

      {/* ─── Titre + extrait ─── */}
      <Pressable onPress={openArticle} style={styles.body}>
        <NativeText variant="heading" numberOfLines={2} style={styles.title}>
          {article.title}
        </NativeText>
        {excerpt ? (
          <NativeText variant="footnote" tone="secondary" numberOfLines={2}>
            {excerpt}
          </NativeText>
        ) : null}
      </Pressable>

      {/* ─── Pied : catégorie, lecture, date, action ─── */}
      <View style={styles.footer}>
        <View style={styles.footerMeta}>
          {article.category?.name ? (
            <NativeText variant="caption" tone="brand" numberOfLines={1} style={styles.category}>
              {article.category.name}
            </NativeText>
          ) : null}
          {article.readingTime > 0 ? (
            <View style={styles.metaItem}>
              <Timer size={13} color={palette.textTertiary} strokeWidth={2} />
              <NativeText variant="caption" tone="secondary">
                {article.readingTime} {t('article.min_read', 'min')}
              </NativeText>
            </View>
          ) : null}
          <NativeText variant="caption" tone="tertiary" numberOfLines={1}>
            {date}
          </NativeText>
        </View>
        <Pressable
          onPress={openArticle}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('article.read', 'Lire')}
          style={({ pressed }) => [
            styles.readButton,
            { backgroundColor: palette.primarySoft, opacity: pressed ? 0.65 : 1 },
          ]}
        >
          <ArrowUpRight size={17} color={palette.primary} strokeWidth={2.4} />
        </Pressable>
      </View>
    </NativeCard>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    marginBottom: 12,
  },
  coverWrap: {
    height: 172,
    justifyContent: 'flex-end',
  },
  cover: {
    width: '100%',
    height: '100%',
  },
  coverFallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 96,
  },
  coverBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  coverIdentity: {
    flex: 1,
    minWidth: 0,
  },
  coverName: {
    color: '#ffffff',
    fontWeight: '700',
  },
  coverHandle: {
    color: 'rgba(255,255,255,0.82)',
  },
  premiumPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.42)',
  },
  body: {
    paddingHorizontal: 16,
    paddingTop: 14,
    gap: 6,
  },
  title: {
    letterSpacing: -0.3,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
  },
  footerMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  category: {
    fontWeight: '700',
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  readButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
