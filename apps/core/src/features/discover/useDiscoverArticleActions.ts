'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { t } from '@lingui/core/macro';
import {
  toggleBookmarkArticleHomeAction,
  toggleFollowCreatorHomeAction,
  toggleLikePostAction,
  toggleRepostPostAction,
} from '@qoe/sdk/actions/feed';
import type { DiscoverArticleHit, SearchArticleHit } from '@qoe/sdk';
import type { ArticleCardArticle } from '@qoe/ui/cards';
import { toast } from '@qoe/ui/toast';
import { getArticleUrl, routes } from '@qoe/config/routes';
import { createClient } from '@qoe/supabase/client';
import { trackEvent } from '@/lib/analytics';
import {
  useArticleOverlay,
  type OpenArticleInput,
} from '@/components/article-overlay/ArticleOverlayProvider';
import { toIsoOrUndefined } from '@/components/social/search-results';

export interface DiscoverViewerUser {
  id: string;
  email?: string | null;
  name?: string | null;
  avatarUrl?: string | null;
}

export interface UseDiscoverArticleActionsOptions {
  isAuthenticated?: boolean;
  currentUser?: DiscoverViewerUser | null;
}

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

export function useDiscoverArticleActions(options?: UseDiscoverArticleActionsOptions) {
  const router = useRouter();
  const articleOverlay = useArticleOverlay();
  const [bookmarkedOverrides, setBookmarkedOverrides] = useState<Record<string, boolean>>({});
  const [followedOverrides, setFollowedOverrides] = useState<Record<string, boolean>>({});
  const [hiddenArticleIds, setHiddenArticleIds] = useState<Set<string>>(() => new Set());
  const [detectedUser, setDetectedUser] = useState<DiscoverViewerUser | null>(null);

  const explicitAuth = options?.isAuthenticated;
  const explicitUser = options?.currentUser;

  useEffect(() => {
    if (explicitUser !== undefined || explicitAuth !== undefined) return;
    let cancelled = false;
    try {
      const supabase = createClient();
      void supabase.auth
        .getUser()
        .then(({ data }) => {
          if (cancelled) return;
          if (data?.user?.id) {
            setDetectedUser({
              id: data.user.id,
              email: data.user.email ?? null,
            });
          } else {
            setDetectedUser(null);
          }
        })
        .catch(() => {
          if (!cancelled) setDetectedUser(null);
        });
    } catch {
      setDetectedUser(null);
    }
    return () => {
      cancelled = true;
    };
  }, [explicitAuth, explicitUser]);

  const currentUser = useMemo<DiscoverViewerUser | null>(() => {
    if (explicitUser !== undefined) return explicitUser;
    if (explicitAuth === false) return null;
    if (explicitAuth === true) return detectedUser ?? { id: 'authenticated' };
    return detectedUser;
  }, [detectedUser, explicitAuth, explicitUser]);

  const isAuthenticated = Boolean(explicitAuth ?? currentUser);

  const isArticleBookmarked = useCallback(
    (article: Pick<ArticleCardArticle, 'id' | 'isBookmarked' | 'bookmarked'>) => {
      if (article.id in bookmarkedOverrides) {
        return bookmarkedOverrides[article.id];
      }
      return Boolean(article.isBookmarked ?? article.bookmarked);
    },
    [bookmarkedOverrides]
  );

  const isAuthorFollowed = useCallback(
    (authorId: string) => Boolean(followedOverrides[authorId]),
    [followedOverrides]
  );

  const handleFollowToggle = useCallback(
    async (author: ArticleCardArticle['author']) => {
      if (!author.id) return;
      const current = Boolean(followedOverrides[author.id]);
      setFollowedOverrides((prev) => ({ ...prev, [author.id]: !current }));

      const res = await toggleFollowCreatorHomeAction(author.id);
      if (!res.ok) {
        setFollowedOverrides((prev) => ({ ...prev, [author.id]: current }));
        toast.error(res.error.message || t`Impossible de mettre à jour l'abonnement`);
      }
    },
    [followedOverrides]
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

  // 🚫 « Voir moins de contenu comme ça » — même contrat que le feed principal :
  // masque la carte localement ET persiste via POST /api/feed/show-less
  // (ContentFeedback SHOW_LESS + éloignement vectoriel + invalidation cache Discover).
  const handleHideArticle = useCallback(async (article: Pick<ArticleCardArticle, 'id'>) => {
    setHiddenArticleIds((prev) => {
      if (prev.has(article.id)) return prev;
      const next = new Set(prev);
      next.add(article.id);
      return next;
    });
    trackEvent('feed_show_less', { articleId: article.id });
    try {
      const res = await fetch('/api/feed/show-less', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ articleId: article.id }),
      });
      if (res.ok) {
        toast.success(t`Tu verras moins de contenu comme ça.`);
      } else {
        toast.error(t`Erreur lors de la sauvegarde de ta préférence.`);
      }
    } catch {
      toast.error(t`Erreur réseau.`);
    }
  }, []);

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
    currentUser,
    isAuthenticated,
    hiddenArticleIds,
    isArticleBookmarked,
    isAuthorFollowed,
    handleFollowToggle: isAuthenticated ? handleFollowToggle : undefined,
    onHideArticle: isAuthenticated ? handleHideArticle : undefined,
    onLikeToggle,
    onRepostToggle,
    handleBookmarkToggle,
    onOpenArticle,
    onOpenProfile,
  };
}

export type DiscoverArticleActions = ReturnType<typeof useDiscoverArticleActions>;
