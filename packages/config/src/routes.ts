// =====================================================================
// 🗺️ REGISTRE DE ROUTES TYPE-SAFE — qoefi (Silicon Valley Standard)
// =====================================================================
// 📖 Permet de construire TOUTES les URLs du monorepo sans aucune
//    chaîne de caractères hardcodée.
//    Rendu 100% type-safe, autocomplété et incassable au refactoring.
// =====================================================================

import { getMonorepoUrl } from './constants';
import { getMainAppUrl, isMainAppHost, resolveAppUrl } from './domain-hub';
import { buildArticlePath, encodeUrlPath, type CategoryUrlNode } from './article-url';

const studioRoutes = {
  home: () => '/',
  articles: {
    list: () => '/articles',
    new: () => '/articles/new',
    edit: (id: string) => `/articles/${encodeURIComponent(id)}`,
  },
  agenda: () => '/agenda',
  analytics: () => '/analytics',
  audience: () => '/audience',
  monetization: () => '/monetization',
  community: () => '/community',
  books: () => '/books',
  translate: () => '/translate',
  newsletters: () => '/newsletters',
  settings: () => '/settings',
  developer: () => '/developer',
  onboarding: () => '/onboarding',
  media: () => '/media',
  notifications: () => '/notifications',
  pricing: () => '/pricing',
  import: () => '/import',
} as const;

export const routes = {
  /** 📖 Reader Core App (`apps/core`) */
  feed: {
    home: () => '/home',
    login: (options?: { signup?: boolean; redirect?: string }) => {
      const params = new URLSearchParams();
      if (options?.signup) params.set('signup', 'true');
      if (options?.redirect) params.set('redirect', options.redirect);
      const query = params.toString();
      return query ? `/login?${query}` : '/login';
    },
    register: () => '/register',
    library: (tab?: 'bookmarks' | 'highlights' | 'annotations') =>
      tab ? `/library?tab=${tab}` : '/library',
    highlights: () => '/library?tab=highlights',
    /** EPUBs personnels (fiche Plus P1) : ma bibliothèque de livres. */
    ebooks: () => '/library/ebooks',
    ebook: (id: string) => `/library/ebooks/${encodeURIComponent(id)}`,
    billing: () => '/billing',
    pricing: () => '/pricing',
    settings: (section?: 'account' | 'privacy' | 'appearance' | 'data' | 'security') =>
      section ? `/settings/${section}` : '/settings',
    onboarding: () => '/onboarding',
    profile: (
      username: string,
      tab?:
        'thoughts' | 'with_replies' | 'articles' | 'reposts' | 'media' | 'followers' | 'following'
    ) => {
      const clean = encodeURIComponent(username.replace(/^@/, ''));
      if (!tab || tab === 'thoughts') return `/${clean}`;
      return `/${clean}/${tab}`;
    },
    article: (ownerOrSlug: string, articleSlug?: string) => {
      if (articleSlug) {
        return `/${encodeURIComponent(ownerOrSlug.replace(/^@/, ''))}/a/${encodeURIComponent(articleSlug)}`;
      }
      return `/a/${encodeURIComponent(ownerOrSlug)}`;
    },
    shortArticle: (shortCode: string) => `/l/${encodeURIComponent(shortCode)}`,
    thought: (username: string, id: string) =>
      `/${encodeURIComponent(username.replace(/^@/, ''))}/thought/${encodeURIComponent(id)}`,
    notifications: () => '/notifications',
    messages: (id?: string) => (id ? '/messages/' + encodeURIComponent(id) : '/messages'),
    search: () => '/search',
    legal: (slug?: string) => (slug ? `/legal/${encodeURIComponent(slug)}` : '/legal'),
  },

  /** 🎨 Creator Studio App (`apps/studio`) */
  studio: studioRoutes,
  /** @deprecated Utiliser `routes.studio` */
  dashboard: studioRoutes,

  /** 🛡️ Superadmin Dashboard App (`apps/admin`) */
  admin: {
    home: () => '/admin',
    work: () => '/admin/work',
    health: () => '/admin/health',
    system: () => '/admin/system',
    users: {
      list: () => '/admin/users',
      detail: (id: string) => `/admin/users/${encodeURIComponent(id)}`,
    },
    reports: () => '/admin/reports',
    abuse: () => '/admin/abuse',
    appeals: () => '/admin/appeals',
    incidents: () => '/admin/incidents',
    support: {
      list: () => '/admin/support',
      articles: () => '/admin/support/articles',
    },
    subscriptions: () => '/admin/subscriptions',
    imports: () => '/admin/imports',
    campaigns: () => '/admin/campaigns',
    widgets: () => '/admin/widgets',
    notifications: () => '/admin/notifications',
    emailHealth: () => '/admin/email-health',
    emailModeration: () => '/admin/email-moderation',
    storage: () => '/admin/storage',
    retention: () => '/admin/retention',
    config: () => '/admin/config',
    frontend: () => '/admin/frontend',
    translations: () => '/admin/translations',
    api: () => '/admin/api',
    oauth: () => '/admin/oauth',
    features: () => '/admin/features',
    settings: () => '/admin/settings',
    sandbox: () => '/admin/sandbox',
    legal: () => '/admin/legal',
    approvals: () => '/admin/approvals',
    compliance: () => '/admin/compliance',
    audit: () => '/admin/audit',
    access: {
      list: () => '/admin/access',
      roles: () => '/admin/access/roles',
      decisions: () => '/admin/access/decisions',
    },
  },

  /** 📱 Application Expo (routes expo-router, hrefs web inclus). */
  mobile: {
    feed: () => '/',
    explore: () => '/explore',
    notifications: () => '/notifications',
    messages: () => '/messages',
    profile: () => '/profile',
    user: () => '/user/[username]' as const,
    library: () => '/library',
    history: () => '/history',
    billing: () => '/billing',
    /** @deprecated Utiliser `routes.mobile.billing` */
    wallet: () => '/wallet',
    settings: () => '/settings',
    support: () => '/support',
    appeals: () => '/settings/appeals',
    compose: (mode?: 'thought' | 'article') =>
      mode ? `/compose?mode=${encodeURIComponent(mode)}` : '/compose',
    ebooks: (id?: string) => (id ? `/ebooks/${encodeURIComponent(id)}` : '/ebooks'),
    whatsNew: () => '/whats-new',
    onboarding: () => '/onboarding',
    joinMedia: (token?: string) =>
      token ? `/join/media?token=${encodeURIComponent(token)}` : '/join/media',
    joinCollaborate: (token?: string) =>
      token ? `/join/collaborate?token=${encodeURIComponent(token)}` : '/join/collaborate',
    resetPassword: () => '/auth/reset-password',
    /** Facette Créateur unifiée (préfixe `/studio/*` conservé pour les deep links). */
    creator: {
      home: () => '/studio',
      analytics: () => '/studio/analytics',
      articleAnalytics: (id: string) => `/studio/analytics/${encodeURIComponent(id)}`,
      articles: () => '/studio/articles',
      newArticle: () => '/studio/articles/new',
      editArticle: (id: string) => `/studio/articles/${encodeURIComponent(id)}`,
      agenda: () => '/studio/agenda',
      comments: () => '/studio/comments',
      assets: () => '/studio/assets',
      categories: () => '/studio/categories',
      books: () => '/studio/books',
      translate: () => '/studio/translate',
      audience: () => '/studio/audience',
      newsletters: () => '/studio/newsletters',
      revenue: () => '/studio/revenue',
      settings: () => '/studio/settings',
      mediaAdmin: (tab?: 'team' | 'invitations' | 'audit' | 'api-keys') =>
        tab ? `/studio/media-admin?tab=${encodeURIComponent(tab)}` : '/studio/media-admin',
      mediaCreate: () => '/studio/media-create',
      developer: () => '/studio/developer',
    },
  },

  /** 🌐 Page d'exposition Hi (`apps/hi`) */
  landing: {
    home: () => '/',
    support: () => '/support',
    legal: (slug?: string) => (slug ? `/legal/${encodeURIComponent(slug)}` : '/legal'),
  },

  /** 🌐 Multi-Tenant Creator Sites (`apps/tenants`) */
  tenant: {
    home: (subdomain: string, host?: string) => `${getMonorepoUrl('tenant', host, subdomain)}/`,
    /**
     * Chemin canonique d'un article tenant.
     *
     * `categorySlug` peut porter une sous-catégorie (`tech/ia`) : on la déplie
     * en `{ parentSlug, slug }` pour que la composition passe par
     * `buildArticlePath`, la SEULE implémentation du chemin canonique. Sans
     * catégorie connue, l'article tombe dans la catégorie par défaut
     * (`/uncategorized/{slug}`) — jamais l'ancienne forme `/article/{slug}`,
     * qui n'existe plus que comme redirection 308.
     */
    article: (subdomain: string, slug: string, host?: string, categorySlug?: string | null) =>
      `${getMonorepoUrl('tenant', host, subdomain)}${buildArticlePath({
        slug,
        category: splitCategorySlug(categorySlug),
      })}`,
    /** Ancienne forme `/article/{slug}` : conservée pour les liens entrante et les tests. */
    articleLegacy: (subdomain: string, slug: string, host?: string) =>
      `${getMonorepoUrl('tenant', host, subdomain)}/article/${encodeURIComponent(slug)}`,
    category: (subdomain: string, categorySlug: string, host?: string) =>
      `${getMonorepoUrl('tenant', host, subdomain)}/${encodeUrlPath(categorySlug)}`,
    shortArticle: (subdomain: string, shortCode: string, host?: string) =>
      `${getMonorepoUrl('tenant', host, subdomain)}/l/${encodeURIComponent(shortCode)}`,
  },
} as const;

export type AppRoutes = typeof routes;

/** Shape minimale pour résoudre l'URL canonique d'un article */
export interface ArticleResolvable {
  slug: string;
  shortCode?: string | null;
  author?: {
    username?: string | null;
    subdomain?: string | null;
    customDomain?: string | null;
    name?: string | null;
    journalist?: {
      username?: string | null;
      id?: string;
    } | null;
  } | null;
  publisher?: {
    slug?: string | null;
    subdomain?: string | null;
    customDomain?: string | null;
    name?: string | null;
  } | null;
  category?: {
    slug?: string | null;
    name?: string | null;
    /** Catégorie parente : chemin `/{parent}/{categorie}/{article}`. */
    parentSlug?: string | null;
  } | null;
  authorUsername?: string | null;
  owner?: string | null;
}

/**
 * Détermine le propriétaire canonique d'un article (Média prioritaire, sinon créateur, sinon fallback).
 */
export function getArticleOwner(article: ArticleResolvable, fallbackOwner?: string): string {
  return (
    article.publisher?.slug ||
    article.publisher?.subdomain ||
    article.author?.username ||
    article.author?.subdomain ||
    article.author?.journalist?.username ||
    article.authorUsername ||
    article.owner ||
    fallbackOwner ||
    'article'
  );
}

/**
 * Chemin canonique d'un article sur le site lecteur (core) : `/<owner>/a/<slug>`.
 *
 * Décision de stratégie, pas un détail d'implémentation : la forme core est LA
 * canonique — c'est elle que la page article déclare en `alternates.canonical`,
 * et c'est donc elle que doit viser un lien court `/article/<slug>`. Cette
 * fonction est la SEULE résolution propriétaire + slug : `generateMetadata` et
 * la redirection des liens courts l'appellent toutes les deux. Si l'une des
 * deux dérivait, le site publierait deux URLs canoniques concurrentes.
 *
 * Basculer vers « le domaine de la publication d'abord » (sous-domaine +
 * catégorie, cf. `getArticleUrl({ preferTenant: true })`) n'est pas un
 * changement de cette fonction seule : il faut bouger les trois étages
 * ensemble (métadonnées canoniques, liens générés, redirections).
 */
export function getCanonicalArticlePath(
  article: ArticleResolvable,
  fallbackOwner: string = 'qoefi'
): string {
  return routes.feed.article(getArticleOwner(article, fallbackOwner), article.slug);
}

/**
 * Déplie « tech/ia » en `{ parentSlug: 'tech', slug: 'ia' }`.
 * Une catégorie racine devient `{ slug: 'tech' }` ; rien devient `null`
 * (et `buildArticlePath` applique alors `uncategorized`).
 */
function splitCategorySlug(categorySlug?: string | null): CategoryUrlNode | null {
  const parts = (categorySlug ?? '').split('/').filter(Boolean);
  if (parts.length === 0) return null;
  const slug = parts[parts.length - 1];
  return parts.length > 1 ? { slug, parentSlug: parts[0] } : { slug };
}

/**
 * Origine de l'application principale, sans jamais lire `window`.
 *
 * C'est ce qui rend `getArticleUrl` déterministe au SSR : le serveur et
 * l'hydratation calculent la même base. Un appelant qui connaît son hôte
 * (route, layout, test) le passe explicitement ; sinon la configuration fait
 * foi (`NEXT_PUBLIC_APP_URL` en dev, `qoe.fi` en production).
 */
function mainAppBase(host?: string): string {
  return host ? getMainAppUrl(host) : resolveAppUrl('app', undefined, { allowWindow: false });
}

/**
 * Génère l'URL d'un article (format feed /:owner/:slug ou format tenant multi-domaine).
 *
 * Ne lit jamais `window` : la cible est un chemin, ou une URL absolue bâtie
 * sur `options.host` / la configuration. C'est le contrat qui empêche le
 * mismatch d'hydratation F897 (SSR `/…` contre client `http://…`).
 */
export function getArticleUrl(
  article: ArticleResolvable,
  options?: {
    preferTenant?: boolean;
    fallbackOwner?: string;
    host?: string;
    absolute?: boolean;
  }
): string {
  if (options?.preferTenant) {
    const customDomain = article.publisher?.customDomain || article.author?.customDomain;
    // Une seule composition de chemin, la même que `resolveArticleShareUrl`
    // (`@qoe/sdk`) et que la redirection `/article/{slug}` côté tenants.
    const tenantPath = buildArticlePath(article);
    if (customDomain) {
      return `https://${customDomain}${tenantPath}`;
    }
    const subdomain = article.publisher?.subdomain || article.author?.subdomain;
    if (subdomain) {
      return `${getMonorepoUrl('tenant', options?.host, subdomain)}${tenantPath}`;
    }
  }

  const owner = getArticleOwner(article, options?.fallbackOwner);
  const relativePath = routes.feed.article(owner, article.slug);
  const activeHost = options?.host;

  const shouldBeAbsolute =
    Boolean(options?.absolute) || (activeHost ? !isMainAppHost(activeHost) : false);

  if (shouldBeAbsolute) {
    return `${mainAppBase(activeHost)}${relativePath}`;
  }

  return relativePath;
}

/**
 * Chemin interne d'une URL de route (chemin + query + hash).
 *
 * `getArticleUrl` renvoie une URL absolue dès que l'hôte courant n'est pas
 * l'hôte principal : port de dev (15402), e2e sur 3010, tenants sur 15403.
 * Or `history.pushState` lève une SecurityError si l'URL n'a pas l'origine du
 * document — l'overlay d'article ne s'ouvrait alors jamais (6 tests e2e
 * rouges : `#article-content` introuvable). Pour une navigation interne, seule
 * la partie chemin compte, et elle est toujours servie par l'app courante.
 */
export function sameOriginPath(url: string): string {
  if (!url || url.startsWith('/')) return url;
  try {
    const { pathname, search, hash } = new URL(url);
    return `${pathname}${search}${hash}`;
  } catch {
    return url;
  }
}

/**
 * Génère l'URL courte `/l/{shortCode}` d'un article si `article.shortCode` est présent.
 */
export function getArticleShortUrl(
  article: Pick<ArticleResolvable, 'shortCode' | 'author' | 'publisher'>,
  options?: {
    preferTenant?: boolean;
    host?: string;
    absolute?: boolean;
  }
): string | null {
  const shortCode = article.shortCode?.trim();
  if (!shortCode) return null;

  if (options?.preferTenant) {
    const customDomain = article.publisher?.customDomain || article.author?.customDomain;
    if (customDomain) {
      return `https://${customDomain}/l/${encodeURIComponent(shortCode)}`;
    }
    const subdomain = article.publisher?.subdomain || article.author?.subdomain;
    if (subdomain) {
      return routes.tenant.shortArticle(subdomain, shortCode, options?.host);
    }
  }

  const relativePath = routes.feed.shortArticle(shortCode);
  const activeHost = options?.host;

  const shouldBeAbsolute =
    Boolean(options?.absolute) || (activeHost ? !isMainAppHost(activeHost) : false);

  if (shouldBeAbsolute) {
    return `${mainAppBase(activeHost)}${relativePath}`;
  }

  return relativePath;
}

/**
 * Génère l'URL canonique d'une pensée (format absolu feed: https://qoe.fi/:username/thought/:id).
 * S'adapte dynamiquement au contexte d'environnement (lvh.me, qoe.test, production).
 */
export function getThoughtUrl(
  username?: string | null,
  id?: string | null,
  options?: {
    host?: string;
  }
): string {
  const mainAppUrl = getMainAppUrl(options?.host);
  const cleanUser = (username || 'author').replace(/^@/, '');
  const cleanId = id || '';
  return `${mainAppUrl}${routes.feed.thought(cleanUser, cleanId)}`;
}

/**
 * Génère l'URL d'un profil utilisateur.
 * S'adapte au contexte d'exécution (absolu si appelé depuis un autre sous-domaine/tenant).
 */
export function getProfileUrl(
  username?: string | null,
  options?: {
    tab?:
      'thoughts' | 'with_replies' | 'articles' | 'reposts' | 'media' | 'followers' | 'following';
    host?: string;
    absolute?: boolean;
  }
): string {
  const cleanUser = (username || 'author').replace(/^@/, '');
  const relativePath = routes.feed.profile(cleanUser, options?.tab);
  const activeHost = options?.host;

  const shouldBeAbsolute =
    Boolean(options?.absolute) || (activeHost ? !isMainAppHost(activeHost) : false);

  if (shouldBeAbsolute) {
    return `${mainAppBase(activeHost)}${relativePath}`;
  }

  return relativePath;
}
