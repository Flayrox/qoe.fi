// =====================================================================
// 🗞️ ArticleCard — Carte article bord-à-bord (NativeEditorialCard)
// =====================================================================
// - Bord-à-bord hairline (zéro boîte `outlined` à marges 16px).
// - Titre Newsreader, couverture 16:9 `R=14` uniquement si présente.
// - Byline unifiée (auteur + publication squircle).
// - `NativeActionBar` inline (commenter, signet, partager).
// - Date compacte via `timeAgoCompact` (0 `'fr-FR'` en dur, 0 hex brut).
// =====================================================================

import { timeAgoCompact } from '@qoe/formatters';
import { getI18n } from '@qoe/i18n/core';
import type { FeedArticle } from '@qoe/sdk/mobile';
import { router } from 'expo-router';
import { useState } from 'react';
import { Share } from 'react-native';

import { NativeActionBar, NativeEditorialCard } from '@/components/ui';
import { Toast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>?/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function ArticleCard({ article }: { article: FeedArticle }) {
  const locale = getI18n().locale || 'fr';
  const [bookmarked, setBookmarked] = useState(false);
  const [busyBookmark, setBusyBookmark] = useState(false);

  const publisherName = article.publisher?.name || 'qoefi';
  const authorHandle = article.author?.username || article.publisher?.slug || 'qoefi';
  const excerpt = stripHtml(article.content || '').slice(0, 150) || null;
  const publishedAtLabel = timeAgoCompact(article.createdAt, { locale });
  const readingTimeLabel =
    article.readingTime > 0 ? `${article.readingTime} ${t('article.min_read', 'min')}` : null;

  const hasDistinctPublication = Boolean(
    article.publisher?.name && article.publisher.name !== article.author?.name
  );

  const shareUrl = `https://qoe.fi/${(article.publisher?.slug || authorHandle).replace(/^@/, '')}/${article.slug}`;

  const openArticle = () => {
    router.push({
      pathname: '/article/[slug]',
      params: { slug: article.slug, publisherId: article.publisherId },
    });
  };

  const openAuthor = () => {
    if (!authorHandle) return;
    router.push({ pathname: '/user/[username]', params: { username: authorHandle } });
  };

  const openPublication = () => {
    const pubHandle = article.publisher?.slug || article.publisher?.subdomain || publisherName;
    if (!pubHandle) return;
    router.push({ pathname: '/user/[username]', params: { username: pubHandle } });
  };

  const handleBookmark = () => {
    if (busyBookmark) return;
    const next = !bookmarked;
    setBookmarked(next);
    setBusyBookmark(true);
    playHaptic(next ? 'ToggleOn' : 'ToggleOff');

    void apiClient
      .toggleBookmark(article.id, 'article')
      .then((res) => {
        if (res.ok) {
          const confirmed = Boolean(res.data?.bookmarked);
          setBookmarked(confirmed);
          Toast.show(
            confirmed
              ? t('post.bookmarked', 'Ajouté à vos signets')
              : t('post.unbookmarked', 'Retiré de vos signets'),
            'success'
          );
        } else {
          setBookmarked(!next);
        }
      })
      .catch(() => {
        setBookmarked(!next);
      })
      .finally(() => {
        setBusyBookmark(false);
      });
  };

  const handleShare = () => {
    playHaptic('Light');
    void Share.share({
      title: article.title,
      message: `${article.title}\n${shareUrl}`,
      url: shareUrl,
    }).catch(() => {});
  };

  return (
    <NativeEditorialCard
      variant="feed"
      title={article.title}
      excerpt={excerpt}
      coverUrl={article.imageUrl || null}
      author={{
        id: article.author?.id,
        name: article.author?.name || publisherName,
        username: article.author?.username ?? article.publisher?.subdomain ?? authorHandle,
        logoUrl: article.author?.logoUrl || article.publisher?.logoUrl,
        isCertified: article.author?.isCertified,
        type: article.author?.type ?? article.publisher?.type,
      }}
      publication={
        hasDistinctPublication
          ? {
              name: article.publisher.name,
              slug: article.publisher.slug,
              logoUrl: article.publisher.logoUrl,
            }
          : null
      }
      publicationPrefix={t('article.in_publication', 'dans')}
      category={article.category?.name ?? null}
      readingTimeLabel={readingTimeLabel}
      publishedAtLabel={publishedAtLabel}
      isPremium={Boolean(article.isPremium)}
      premiumLabel={t('article.premium_short', 'Premium')}
      recyclingKey={article.id}
      onPress={openArticle}
      onPressAuthor={openAuthor}
      onPressPublication={hasDistinctPublication ? openPublication : openAuthor}
      footer={
        <NativeActionBar
          size="sm"
          locale={locale}
          bookmarked={bookmarked}
          onReply={openArticle}
          onBookmark={handleBookmark}
          onShare={handleShare}
          showBookmark
          showShare
          labels={{
            reply: t('article.comments', 'Commenter'),
            repost: t('feed.repost', 'Repartager'),
            like: t('feed.like', 'J’aime'),
            bookmark: t('post.bookmark', 'Enregistrer'),
            share: t('share.share', 'Partager'),
          }}
        />
      }
    />
  );
}
