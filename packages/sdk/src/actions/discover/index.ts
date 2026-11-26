'use server';

// =====================================================================
// 🧭 actions/discover — Server Actions de découverte (/v1/discover)
// =====================================================================
// Charge les étagères éditoriales et algorithmiques de /search (Discover)
// via l'API Go. Tolérant aux invités (`requireAuth: false`).
// =====================================================================

import { safeAction } from '../utils/safe-action';
import { goFetch } from '../utils/go-client';

export type DiscoverShelfKind =
  'out_of_bubble' | 'because_you_liked' | 'topic_carousel' | 'suggested_creators';

export interface DiscoverShelfAnchor {
  id: string;
  title: string;
  slug?: string;
}

export interface DiscoverArticleHit {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  coverImage: string | null;
  readingTime: number;
  publishedAt: string;
  authorId: string;
  author: {
    id: string;
    name: string | null;
    username: string | null;
    logoUrl: string | null;
    isCertified: boolean;
  };
  publisher: {
    id: string;
    name: string;
    slug: string;
    subdomain: string | null;
    customDomain: string | null;
    logoUrl: string | null;
    type: 'PERSONAL' | 'MEDIA';
  };
  category: { id: string; name: string; slug: string } | null;
  likesCount: number;
  repostsCount: number;
  commentsCount: number;
  isLiked: boolean;
  isBookmarked: boolean;
  isReposted: boolean;
}

export interface DiscoverCreatorHit {
  id: string;
  name: string;
  username: string;
  subdomain: string | null;
  customDomain: string | null;
  logoUrl: string | null;
  heroText: string | null;
  isCertified: boolean;
  affinityScore: number;
  recentArticleTitle: string | null;
  subscribersCount: number;
}

export interface DiscoverShelf {
  kind: DiscoverShelfKind;
  id: string;
  title: string;
  anchor?: DiscoverShelfAnchor;
  articles?: DiscoverArticleHit[];
  creators?: DiscoverCreatorHit[];
}

export const getDiscoverShelvesAction = safeAction<void | undefined, { shelves: DiscoverShelf[] }>(
  async () => {
    const res = await goFetch<{ shelves: DiscoverShelf[] }>('/v1/discover');
    return {
      shelves: res.shelves ?? [],
    };
  },
  { requireAuth: false }
);
