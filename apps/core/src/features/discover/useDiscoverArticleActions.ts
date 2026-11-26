'use client';

import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import { t } from '@lingui/core/macro';
import {
  toggleBookmarkArticleHomeAction,
  toggleLikePostAction,
  toggleRepostPostAction,
} from '@qoe/sdk/actions/feed';
import type { DiscoverArticleHit, SearchArticleHit } from '@qoe/sdk';
import type { ArticleCardArticle } from '@qoe/ui/cards';
import { toast } from '@qoe/ui/toast';
import { getArticleUrl, routes } from '@qoe/config/routes';
import {
  useArticleOverlay,
  type OpenArticleInput,
} from '@/components/article-overlay/ArticleOverlayProvider';
import { toIsoOrUndefined } from '@/components/social/search-results';

export function mapDiscoverArticleToCard(hit: DiscoverArticleHit): ArticleCardArticle {
  return {
    id: hit.id,
    title: hit.title,
    slug: hit.slug,
    content: hit.excerpt,
    imageUrl: hit.coverImage,
    published: true,
    isPremium: false,
    readingTime: hit.readingTime,
    createdAt: hit.publishedAt,
    likesCount: hit.likesCount,
    liked: hit.isLiked,
    repostsCount: hit.repostsCount,
    reposted: hit.isReposted,
    isBookmarked: hit.isBookmarked,
    bookmarked: hit.isBookmarked,
    repliesCount: hit.commentsCount,
    publisher: hit.publisher,
    author: {
      id: hit.author.id,
      name: hit.author.name,
      username: hit.author.username,
      logoUrl: hit.author.logoUrl,
      isCertified: hit.author.isCertified,
      subdomain: hit.publisher.subdomain,
      customDomain: hit.publisher.customDomain,
      type: hit.publisher.type,
    },
    category: hit.category ? { name: hit.category.name, slug: hit.category.slug } : null,
  };
}

export function mapSearchArticleToCard(hit: SearchArticleHit): ArticleCardArticle {
  return {
    id: hit.id,
    title: hit.title,
    slug: hit.slug,
    content: hit.content,
    imageUrl: hit.imageUrl ?? null,
    published: hit.published,
    isPremium: hit.isPremium,
    readingTime: hit.readingTime ?? 1,
    createdAt: toIsoOrUndefined(hit.createdAt) ?? new Date().toISOString(),
    author: {
      id: hit.authorId,
      name: null,
      username: null,
      logoUrl: null,
    },
    category: null,
  };
}

export function useDiscoverArticleActions() {
  const router = useRouter();
  const articleOverlay = useArticleOverlay();
  const [bookmarkedOverrides, setBookmarkedOverrides] = useState<Record<string, boolean>>({});

  const isArticleBookmarked = useCallback(
    (article: Pick<ArticleCardArticle, 'id' | 'isBookmarked' | 'bookmarked'>) => {
      if (article.id in bookmarkedOverrides) {
        return bookmarkedOverrides[article.id];
      }
      return Boolean(article.isBookmarked ?? article.bookmarked);
    },
    [bookmarkedOverrides]
  );

  const onLikeToggle = useCallback(async (art: ArticleCardArticle) => {
    const res = await toggleLikePostAction(art.id);
    if (!res.ok) {
      toast.error(res.error.message || t`Impossible de liker cet article`);
      throw new Error(res.error.message || 'Like failed');
    }
  }, []);

  const onRepostToggle = useCallback(async (art: ArticleCardArticle) => {
    const res = await toggleRepostPostAction(art.id);
    if (!res.ok) {
      toast.error(res.error.message || t`Impossible de reposter cet article`);
      throw new Error(res.error.message || 'Repost failed');
    }
  }, []);

  const handleBookmarkToggle = useCallback(
    async (art: ArticleCardArticle) => {
      const current = isArticleBookmarked(art);
      setBookmarkedOverrides((prev) => ({ ...prev, [art.id]: !current }));

      const res = await toggleBookmarkArticleHomeAction(art.id);
      if (!res.ok) {
        setBookmarkedOverrides((prev) => ({ ...prev, [art.id]: current }));
        toast.error(res.error.message || t`Impossible de mettre à jour le favori`);
      }
    },
    [isArticleBookmarked]
  );

  const onOpenArticle = useCallback(
    (art: Partial<ArticleCardArticle> & { slug?: string | null; title?: string }) => {
      if (!art.slug) return;
      const input: OpenArticleInput = {
        id: art.id,
        title: art.title ?? '',
        slug: art.slug,
        content: art.content ?? null,
        imageUrl: art.imageUrl ?? null,
        isPremium: art.isPremium,
        createdAt: toIsoOrUndefined(
          art.createdAt instanceof Date ? art.createdAt.toISOString() : art.createdAt
        ),
        author: art.author
          ? {
              id: art.author.id,
              name: art.author.name,
              username: art.author.username ?? undefined,
              subdomain: art.author.subdomain ?? undefined,
              customDomain: art.author.customDomain ?? undefined,
            }
          : undefined,
      };
      if (articleOverlay) {
        articleOverlay.openArticle(input, { source: 'feed' });
      } else {
        window.location.href = getArticleUrl(input);
      }
    },
    [articleOverlay]
  );

  const onOpenProfile = useCallback(
    (username: string) => {
      router.push(routes.feed.profile(username));
    },
    [router]
  );

  return {
    isArticleBookmarked,
    onLikeToggle,
    onRepostToggle,
    handleBookmarkToggle,
    onOpenArticle,
    onOpenProfile,
  };
}
