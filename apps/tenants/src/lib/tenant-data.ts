'use server';

// =====================================================================
// 🏗️ tenant-data — couche de données des pages tenant (Go-only, Phase 3)
// =====================================================================
// Remplace les reads Prisma des pages tenant par les endpoints Go :
//   - GET /v1/publishers/by-domain/{domain}          (home + header + layout)
//   - GET /v1/publishers/by-domain/{domain}/article/{slug} (article bundle)
//   - GET /v1/articles/{id}/highlights                 (publics + les siens)
//   - GET /v1/highlights/{id}/comments                 (commentaires d'annotation)
//   - GET /v1/home/onboarding                          (données du modal)
// =====================================================================

import { goFetch } from '@qoe/sdk/actions/utils/go-client';
import type { AnnotationItem, HighlightItem } from '@qoe/ui/annotations';
import type { CanonicalDocument } from '@qoe/ui/annotations/canonical-document';

export interface TenantNavItem {
  id: string;
  label: string;
  url: string;
  order: number;
  isExternal: boolean;
  publisherId: string;
  parentId: string | null;
}

export interface TenantSocialLink {
  id: string;
  platform: string;
  url: string;
  order: number;
  publisherId: string;
}

export interface TenantCategory {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  parentId?: string | null;
  parentSlug?: string | null;
  isDefault?: boolean;
  parent?: {
    id: string;
    name: string;
    slug: string;
  } | null;
}

export interface TenantArticleSummary {
  id: string;
  title: string;
  slug: string;
  content: string;
  imageUrl?: string | null;
  published: boolean;
  isPremium: boolean;
  visibility: string;
  readingTime: number;
  createdAt: string;
  categoryId?: string | null;
  category?: TenantCategory | null;
  likesCount?: number;
  commentsCount?: number;
  repostsCount?: number;
  isLiked?: boolean;
  isReposted?: boolean;
}

export interface TenantTeamMember {
  id: string;
  name: string;
  username?: string | null;
  logoUrl?: string | null;
  bio?: string | null;
  role: string;
  isCertified: boolean;
}

export interface TenantPublisher {
  id: string;
  type: string;
  name: string;
  slug: string;
  bio: string | null;
  logoUrl: string | null;
  isCertified: boolean;
  subdomain: string | null;
  customDomain: string | null;
  umamiWebsiteId: string | null;
  accentColor: string | null;
  fontFamily: string | null;
  heroText: string | null;
  headerImageUrl: string | null;
  footerText: string | null;
  themeMode: string | null;
  layoutStyle: string | null;
  allowIndexing: boolean;
  allowPublicAnnotations: boolean;
  allowComments: boolean;
  seoTitle: string | null;
  seoDescription: string | null;
  supportUrl: string | null;
  stripeAccountId: string | null;
  navigation: TenantNavItem[];
  socialLinks: TenantSocialLink[];
  categories: TenantCategory[];
  articles?: TenantArticleSummary[];
  team?: TenantTeamMember[];
  siteOptions?: Record<string, unknown> | null;
  site_options?: Record<string, unknown> | null;
  user: {
    id: string;
    username: string | null;
    name?: string | null;
    logoUrl?: string | null;
  } | null;
}

export interface TenantArticleAuthor {
  id: string;
  name?: string | null;
  username?: string | null;
  logoUrl?: string | null;
  type?: 'PERSONAL' | 'MEDIA' | string | null;
}

export interface TenantArticle {
  id: string;
  title: string;
  slug: string;
  content: string;
  published: boolean;
  status: string;
  isPremium: boolean;
  visibility: string;
  /**
   * 🔒 Zéro-fuite : le backend Go tronque DÉJÀ le contenu au paywall pour un
   * lecteur non autorisé. `accessGranted === false` signifie que `content` EST
   * l'aperçu public exact (le marqueur de coupure a disparu) — ne pas le
   * retronquer, sous peine de raboter le teaser légitime.
   */
  accessGranted?: boolean;
  isTruncated?: boolean;
  imageUrl?: string | null;
  coverAlt?: string;
  coverDecorative?: boolean;
  readingTime: number;
  allowPublicAnnotations: boolean;
  allowComments: boolean;
  allowDownload?: boolean;
  seoTitle?: string | null;
  seoDescription?: string | null;
  createdAt: string;
  originArticleId?: string | null;
  canonicalType?: string;
  canonicalUrl?: string | null;
  originPublisher?: {
    id: string;
    name: string;
    slug: string;
    type?: string;
    logoUrl?: string | null;
  } | null;
  authorId: string;
  category?: TenantCategory | null;
  author?: TenantArticleAuthor | null;
  authors?: TenantArticleAuthor[] | null;
  subtitle?: string | null;
  likesCount?: number;
  commentsCount?: number;
  repostsCount?: number;
  isLiked?: boolean;
  isReposted?: boolean;
}

export interface TenantArticleBundle {
  publisher: TenantPublisher;
  article: TenantArticle;
  entitlements: { isMember: boolean; isPaidSubscriber: boolean; tierId?: string };
  bookmarked: boolean;
  followed: boolean;
  isViaAttribution: boolean;
  attributionCategorySlug?: string | null;
}

interface GoHighlight {
  id: string;
  text: string;
  note: string | null;
  isPublic: boolean;
  isOfficial: boolean;
  upvotesCount: number;
  viewerUpvoted: boolean;
  commentsCount: number;
  createdAt: string;
  /** Ancres canoniques (offsets code points dans le document de l'article). */
  canonicalStart?: number;
  canonicalEnd?: number;
  contentSha?: string;
  reader: {
    id: string;
    name: string | null;
    username: string | null;
    logoUrl: string | null;
    type?: 'PERSONAL' | 'MEDIA' | string | null;
  };
}

interface GoAnnotationComment {
  id: string;
  content: string;
  createdAt: string;
  highlightId: string;
  author: {
    id: string;
    name?: string | null;
    username?: string | null;
    logoUrl?: string | null;
    type?: 'PERSONAL' | 'MEDIA' | string | null;
  };
}

/** Publisher tenant (home + header + metadata). Retourne null sur 404. */
export async function fetchTenantPublisher(domain: string): Promise<TenantPublisher | null> {
  try {
    return await goFetch<TenantPublisher>(`/v1/publishers/by-domain/${encodeURIComponent(domain)}`);
  } catch (err) {
    if ((err as { status?: number })?.status === 404) return null;
    throw err;
  }
}

/** Hit Meilisearch d'article (GET /search/articles). */
export interface TenantSearchArticleHit {
  id: string;
  title: string;
  slug: string;
  content?: string;
  imageUrl?: string | null;
  readingTime?: number;
  isPremium: boolean;
  categoryId?: string | null;
  publisherId?: string | null;
  /** Millisecondes epoch (document Meilisearch). */
  createdAt: number;
}

/**
 * Recherche d'articles d'une publication via Meilisearch (Go).
 * Retourne null si l'API est indisponible : l'appelant retombe alors sur le
 * bundle `publisher.articles` pour ne jamais casser la page.
 */
export async function fetchTenantSearchArticles(
  publisherId: string,
  query: string,
  categoryId?: string,
  limit = 20
): Promise<TenantSearchArticleHit[] | null> {
  if (!query.trim()) return [];
  const params = new URLSearchParams({
    q: query,
    limit: String(limit),
    publisherId,
  });
  if (categoryId) params.set('categoryId', categoryId);
  try {
    const res = await goFetch<{ hits: TenantSearchArticleHit[] }>(
      `/search/articles?${params.toString()}`
    );
    return res.hits ?? [];
  } catch (err) {
    console.warn('[tenant-data] fetchTenantSearchArticles:', err);
    return null;
  }
}

/**
 * Variante PUBLIQUE de fetchTenantPublication pour /sitemap.xml : fetch
 * direct sans goFetch (qui lit les cookies Supabase pour le Bearer —
 * `cookies()` lève DynamicServerError pendant le (pré)rendu du sitemap,
 * ce qui vidait silencieusement les sitemaps tenants).
 */
export async function fetchPublicTenantPublisher(domain: string): Promise<TenantPublisher | null> {
  try {
    const base = (process.env.QOE_API_URL || 'http://localhost:8090').replace(/\/$/, '');
    const res = await fetch(`${base}/v1/publishers/by-domain/${encodeURIComponent(domain)}`, {
      next: { revalidate: 3600 },
    });
    if (!res.ok) return null;
    return (await res.json()) as TenantPublisher;
  } catch (err) {
    console.error('[tenants/sitemap] fetch publication:', err);
    return null;
  }
}

/** Article bundle tenant (article + publication + entitlements + interactions). */
export async function fetchTenantArticle(
  domain: string,
  slug: string
): Promise<TenantArticleBundle | null> {
  try {
    return await goFetch<TenantArticleBundle>(
      `/v1/publishers/by-domain/${encodeURIComponent(domain)}/article/${encodeURIComponent(slug)}`
    );
  } catch (err) {
    if ((err as { status?: number })?.status === 404) return null;
    throw err;
  }
}

/**
 * Document canonique d'un article (blocs + texte plat + offsets).
 * GET /v1/articles/{id}/document — base des ancres des surlignages.
 * null si indisponible (contenu vide, erreur) → repli sur le moteur hérité.
 */
export async function fetchCanonicalDocument(articleId: string): Promise<CanonicalDocument | null> {
  try {
    const doc = await goFetch<CanonicalDocument>(
      `/v1/articles/${encodeURIComponent(articleId)}/document`
    );
    if (!doc || !Array.isArray(doc.blocks) || !doc.text) return null;
    return doc;
  } catch (err) {
    if ((err as { status?: number })?.status === 404) return null;
    console.error('[tenant-data] fetchCanonicalDocument:', err);
    return null;
  }
}

/**
 * Surlignages d'un article : publics + les siens (privés) + commentaires.
 * GET /v1/articles/{id}/highlights puis GET /v1/highlights/{id}/comments.
 */
export async function fetchArticleHighlights(articleId: string): Promise<{
  publicHighlights: AnnotationItem[];
  myPrivateHighlights: HighlightItem[];
}> {
  try {
    const highlights = await goFetch<GoHighlight[]>(
      `/v1/articles/${encodeURIComponent(articleId)}/highlights`
    );
    const items: AnnotationItem[] = await Promise.all(
      highlights.map(async (h) => {
        let comments: GoAnnotationComment[] = [];
        if (h.commentsCount > 0) {
          try {
            comments = await goFetch<GoAnnotationComment[]>(
              `/v1/highlights/${encodeURIComponent(h.id)}/comments`
            );
          } catch {
            comments = [];
          }
        }
        return {
          id: h.id,
          text: h.text,
          note: h.note,
          isPublic: h.isPublic,
          isOfficial: h.isOfficial,
          upvotesCount: h.upvotesCount,
          hasUpvoted: h.viewerUpvoted,
          createdAt: h.createdAt,
          canonicalStart: h.canonicalStart,
          canonicalEnd: h.canonicalEnd,
          contentSha: h.contentSha,
          reader: {
            id: h.reader.id,
            name: h.reader.name,
            username: h.reader.username,
            logoUrl: h.reader.logoUrl,
            type: h.reader.type,
          },
          comments: comments as unknown as AnnotationItem['comments'],
        };
      })
    );

    // Publics (officiels ou publics) pour l'annotation Genius ; les siens
    // (privés, non officiels) pour le carnet personnel.
    const publicHighlights = items.filter((h) => h.isOfficial || h.isPublic);
    const myPrivateHighlights = items
      .filter((h) => !h.isPublic && !h.isOfficial)
      .map((h) => ({
        id: h.id,
        text: h.text,
        note: h.note ?? null,
        isPublic: false,
        isOfficial: false,
        upvotesCount: h.upvotesCount,
        createdAt: h.createdAt,
        canonicalStart: h.canonicalStart,
        canonicalEnd: h.canonicalEnd,
        contentSha: h.contentSha,
      }));
    return { publicHighlights, myPrivateHighlights };
  } catch (err) {
    console.error('[tenant-data] fetchArticleHighlights:', err);
    return { publicHighlights: [], myPrivateHighlights: [] };
  }
}

export interface RecommendationItem {
  id: string;
  name: string;
  slug: string;
  subdomain: string;
  customDomain?: string | null;
  logoUrl?: string | null;
  description?: string | null;
  authorName?: string | null;
  authorHandle?: string | null;
  authorAvatarUrl?: string | null;
  articlesCount: number;
  subscribersCount: number;
}

/** Recommandations croisées entre créateurs (réseau fédéré). */
export async function fetchTenantRecommendations(domain: string): Promise<RecommendationItem[]> {
  try {
    const res = await goFetch<{ items: RecommendationItem[] }>(
      `/v1/publishers/by-domain/${encodeURIComponent(domain)}/recommendations`
    );
    return res?.items ?? [];
  } catch (err) {
    // 404 = publisher inexistant : c'est le cas NORMAL d'un sous-domaine sans
    // publication, et l'appelant fait `notFound()` (même contrat que
    // `fetchTenantPublisher`). Crier une erreur avec stack à chaque hit noyait
    // les vraies pannes (mesuré le 2026-12-08 sur `inconnu-xyz.qoe.test`).
    if ((err as { status?: number })?.status === 404) return [];
    console.warn('[tenant-data] fetchTenantRecommendations:', err);
    return [];
  }
}

export interface TenantThoughtItem {
  id: string;
  content: string;
  createdAt: string;
  imageUrl?: string | null;
  likeCount?: number;
  repostCount?: number;
  replyCount?: number;
  isPinned?: boolean;
  author: {
    id: string;
    name: string | null;
    username: string | null;
    logoUrl?: string | null;
    isCertified?: boolean;
    type?: 'PERSONAL' | 'MEDIA' | string | null;
  };
  attachments?: Array<{ id?: string; url: string; type?: string; altText?: string | null }> | null;
  poll?: unknown;
  articleQuote?: {
    id: string;
    title: string;
    slug: string;
    isPremium: boolean;
    publisher: {
      name: string;
      slug: string;
      logoUrl?: string | null;
    };
    author: {
      name?: string | null;
      username?: string | null;
    };
  } | null;
}

/** Pensées (micro-posts) réelles d'une publication / auteur */
export async function fetchTenantThoughts(
  identifier: string,
  limit = 20,
  offset = 0
): Promise<{ items: TenantThoughtItem[]; hasMore: boolean }> {
  try {
    const res = await goFetch<{
      items: Array<{
        id: string;
        targetPost?: {
          id: string;
          content: string;
          createdAt: string;
          imageUrl?: string | null;
          likeCount?: number;
          repostCount?: number;
          replyCount?: number;
          isPinned?: boolean;
          author?: {
            id: string;
            name: string | null;
            username: string | null;
            logo?: string | null;
            logoUrl?: string | null;
            isCertified?: boolean;
            type?: 'PERSONAL' | 'MEDIA' | string | null;
          };
          attachments?: Array<{
            id?: string;
            url: string;
            type?: string;
            altText?: string | null;
          }> | null;
          poll?: unknown;
          quotedArticle?: {
            id: string;
            title: string;
            slug: string;
            isPremium: boolean;
            publisher: {
              name: string;
              slug: string;
              logoUrl?: string | null;
            };
            author: {
              name?: string | null;
              username?: string | null;
            };
          };
        };
      }>;
      hasMore: boolean;
    }>(`/v1/users/${encodeURIComponent(identifier)}/posts?limit=${limit}&offset=${offset}`);

    const rawList = res?.items || [];
    const items: TenantThoughtItem[] = rawList
      .filter((slice) => Boolean(slice?.targetPost?.id || slice?.id))
      .map((slice) => {
        const p = slice.targetPost || (slice as unknown as NonNullable<typeof slice.targetPost>);
        const author = p?.author || {
          id: '',
          name: null,
          username: null,
          logoUrl: null,
          isCertified: false,
        };
        return {
          id: p.id,
          content: p.content,
          createdAt: p.createdAt,
          imageUrl: p.imageUrl ?? null,
          likeCount: p.likeCount ?? 0,
          repostCount: p.repostCount ?? 0,
          replyCount: p.replyCount ?? 0,
          isPinned: !!p.isPinned,
          author: {
            id: author.id,
            name: author.name ?? null,
            username: author.username ?? null,
            logoUrl: author.logoUrl ?? author.logo ?? null,
            isCertified: !!author.isCertified,
            type: author.type,
          },
          attachments: p.attachments ?? null,
          poll: p.poll ?? null,
          articleQuote: p.quotedArticle ?? null,
        };
      });

    return { items, hasMore: !!res?.hasMore };
  } catch (err) {
    console.warn('[tenant-data] fetchTenantThoughts error:', err);
    return { items: [], hasMore: false };
  }
}

export interface ShortArticleResolution {
  id: string;
  slug: string;
  shortCode?: string | null;
  category?: {
    id?: string;
    name?: string | null;
    slug?: string | null;
    parentId?: string | null;
    parentSlug?: string | null;
  } | null;
}

/**
 * Résout un article via son code court (`GET /v1/articles/short/{code}`).
 * Retourne `null` si introuvable (404).
 */
export async function fetchArticleByShortCode(
  code: string
): Promise<ShortArticleResolution | null> {
  try {
    return await goFetch<ShortArticleResolution>(`/v1/articles/short/${encodeURIComponent(code)}`);
  } catch (err) {
    if ((err as { status?: number })?.status === 404) return null;
    throw err;
  }
}
