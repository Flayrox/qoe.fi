// =====================================================================
// 🗺️ MANIFESTE DE SURFACES — navigation, Cmd+K, hotkeys, RBAC
// =====================================================================
// Une surface déclarée UNE fois alimente la sidebar, la palette Cmd+K, l'aide
// des raccourcis claviers et les gardes RBAC du Studio. Les chemins viennent
// exclusivement de `routes` : aucune URL en dur.
//
// Les `requiredPermission` sont les permissions média réelles
// (`packages/auth/src/media.ts`, parité Go `internal/permissions`) : elles ne
// s'appliquent qu'en workspace MEDIA. Un compte PERSONNEL voit tout.
// =====================================================================

import { routes } from './routes';
import { ADMIN_SURFACES } from './surfaces-admin';
import { MOBILE_SURFACES } from './surfaces-mobile';
import {
  CREATOR_HUB_PILLARS,
  MOBILE_STUDIO_SURFACES,
  type CreatorHubPillar,
  type StudioMobileGroup,
} from './surfaces-mobile-studio';
export { CREATOR_HUB_PILLARS };
export type { CreatorHubPillar, StudioMobileGroup };

export type AppSurfaceScope = 'reader' | 'studio' | 'admin' | 'mobile';

export type SurfaceSection =
  'navigation' | 'library' | 'creation' | 'growth' | 'workspace' | 'system';

export interface SurfaceDescriptor {
  id: string;
  scope: AppSurfaceScope;
  path: string;
  iconName: string;
  /** Libellé par défaut (français), traduit par la surface consommatrice. */
  defaultLabel: string;
  section: SurfaceSection;
  /** Mots-clés de recherche pour le Spotlight (Cmd+K). */
  keywords: string[];
  /** Raccourci clavier éventuel (ex. 'g h'). */
  hotkey?: string;
  /** Permission média requise (absente = accessible à tous les membres). */
  requiredPermission?: string;
  /** Capacité admin requise (`admin.*`), validée par la console au démarrage. */
  capability?: string;
  /** Capacités secondaires utilisées par l'écran admin. */
  alsoUses?: string[];
  /** Phrase décrivant l'écran admin (file, refus, aide). */
  description?: string;
  /** Nom de route expo-router pour un onglet mobile. */
  routeName?: string;
  /** Onglet visible dans l'application native (défaut : true). */
  showOnNative?: boolean;
  /** Onglet visible dans la variante web Expo (défaut : true). */
  showOnWeb?: boolean;
  /** Rang de l'onglet dans la barre native (défaut : ordre du manifeste). */
  nativeOrder?: number;
  /** Rang de l'onglet dans la barre web (défaut : ordre du manifeste). */
  webOrder?: number;
  /** Rôle minimal pour voir une entrée de sidebar mobile. */
  requiredRole?: 'creator';
  /** Lien externe (navigateur) plutôt qu'une route interne. */
  external?: boolean;
  /** Section de la sidebar mobile (principale ou basse). */
  sidebarGroup?: 'main' | 'bottom';
  /** Pôle du Hub Créateur mobile (4 facettes unifiées). */
  studioGroup?: CreatorHubPillar;
  /** Portée workspace d'une surface créateur (`'all'` = perso + média, `'media'` = média uniquement). */
  workspaceScope?: 'all' | 'media';
  showInSidebar: boolean;
  showInCmdK: boolean;
}

/**
 * Liste canonique. L'ordre est celui de la sidebar : un ajout ici rend la
 * surface disponible partout (sidebar, Cmd+K, hotkeys, RBAC) sans modifier les
 * layouts.
 */
export const PLATFORM_SURFACES: readonly SurfaceDescriptor[] = [
  // ── Studio (ordre de la sidebar) ───────────────────────────────────

  {
    id: 'studio.home',
    scope: 'studio',
    path: routes.studio.home(),
    iconName: 'Home',
    defaultLabel: 'Accueil',
    section: 'navigation',
    keywords: ['accueil', 'tableau de bord', 'dashboard', 'home'],
    hotkey: 'g h',
    showInSidebar: true,
    showInCmdK: true,
  },
  {
    id: 'studio.articles',
    scope: 'studio',
    path: routes.studio.articles.list(),
    iconName: 'FileText',
    defaultLabel: 'Articles',
    section: 'creation',
    keywords: ['articles', 'écrits', 'brouillons', 'publications'],
    hotkey: 'g a',
    showInSidebar: true,
    showInCmdK: true,
  },
  {
    id: 'studio.agenda',
    scope: 'studio',
    path: routes.studio.agenda(),
    iconName: 'CalendarDays',
    defaultLabel: 'Agenda',
    section: 'creation',
    keywords: ['agenda', 'calendrier', 'planning', 'programmation', 'échéances', 'idees'],
    hotkey: 'g e',
    showInSidebar: true,
    showInCmdK: true,
  },
  {
    id: 'studio.notifications',
    scope: 'studio',
    path: routes.studio.notifications(),
    iconName: 'Bell',
    defaultLabel: 'Notifications',
    section: 'navigation',
    keywords: ['notifications', 'alertes'],
    showInSidebar: true,
    showInCmdK: true,
  },
  {
    id: 'studio.media',
    scope: 'studio',
    path: routes.studio.media(),
    iconName: 'Building2',
    defaultLabel: 'Médias',
    section: 'workspace',
    keywords: ['médias', 'medias', 'publications', 'espaces'],
    showInSidebar: true,
    showInCmdK: true,
  },
  {
    id: 'studio.newsletters',
    scope: 'studio',
    path: routes.studio.newsletters(),
    iconName: 'Mail',
    defaultLabel: 'Newsletters',
    section: 'growth',
    keywords: ['newsletter', 'email', 'diffusion', 'envoi'],
    hotkey: 'g n',
    requiredPermission: 'media:manage_newsletter',
    showInSidebar: true,
    showInCmdK: true,
  },
  {
    id: 'studio.audience',
    scope: 'studio',
    path: routes.studio.audience(),
    iconName: 'Users',
    defaultLabel: 'Audience',
    section: 'growth',
    keywords: ['audience', 'abonnés', 'abonnes', 'lecteurs', 'followers'],
    hotkey: 'g u',
    requiredPermission: 'media:view_analytics',
    showInSidebar: true,
    showInCmdK: true,
  },
  {
    id: 'studio.translate',
    scope: 'studio',
    path: routes.studio.translate(),
    iconName: 'Compass',
    defaultLabel: 'Traduction',
    section: 'creation',
    keywords: ['traduction', 'traduire', 'langue', 'anglais', 'international'],
    hotkey: 'g t',
    showInSidebar: false,
    showInCmdK: true,
  },
  {
    id: 'studio.books',
    scope: 'studio',
    path: routes.studio.books(),
    iconName: 'Bookmark',
    defaultLabel: 'Livres',
    section: 'creation',
    keywords: ['livres', 'epub', 'ebook', 'recueil', 'compiler'],
    hotkey: 'g b',
    showInSidebar: true,
    showInCmdK: true,
  },
  {
    id: 'studio.community',
    scope: 'studio',
    path: routes.studio.community(),
    iconName: 'Users',
    defaultLabel: 'Communauté',
    section: 'growth',
    keywords: ['communaute', 'commentaires', 'discussion', 'moderation'],
    hotkey: 'g c',
    showInSidebar: true,
    showInCmdK: true,
  },
  {
    id: 'studio.monetization',
    scope: 'studio',
    path: routes.studio.monetization(),
    iconName: 'Wallet',
    defaultLabel: 'Monétisation',
    section: 'growth',
    keywords: ['monetisation', 'revenus', 'abonnements', 'formules', 'stripe', 'paiement'],
    hotkey: 'g m',
    requiredPermission: 'media:manage_billing',
    showInSidebar: true,
    showInCmdK: true,
  },
  {
    id: 'studio.analytics',
    scope: 'studio',
    path: routes.studio.analytics(),
    iconName: 'PieChart',
    defaultLabel: 'Analytics',
    section: 'growth',
    keywords: ['analytics', 'statistiques', 'stats', 'performances'],
    hotkey: 'g s',
    requiredPermission: 'media:view_analytics',
    showInSidebar: true,
    showInCmdK: true,
  },
  {
    id: 'studio.developer',
    scope: 'studio',
    path: routes.studio.developer(),
    iconName: 'Code',
    defaultLabel: 'Développeur',
    section: 'system',
    keywords: ['api', 'développeur', 'developpeur', 'webhook', 'clé'],
    requiredPermission: 'api_keys:manage',
    showInSidebar: true,
    showInCmdK: true,
  },
  {
    id: 'studio.settings',
    scope: 'studio',
    path: routes.studio.settings(),
    iconName: 'Settings',
    defaultLabel: 'Réglages',
    section: 'system',
    keywords: ['réglages', 'reglages', 'paramètres', 'parametres', 'settings'],
    hotkey: 'g ,',
    showInSidebar: true,
    showInCmdK: true,
  },
  {
    id: 'studio.pricing',
    scope: 'studio',
    path: routes.studio.pricing(),
    iconName: 'Wallet',
    defaultLabel: 'Offre Pro',
    section: 'system',
    keywords: ['abonnement', 'offre', 'paiement', 'pricing', 'facturation'],
    showInSidebar: true,
    showInCmdK: true,
  },
  {
    id: 'studio.new-article',
    scope: 'studio',
    path: routes.studio.articles.new(),
    iconName: 'Plus',
    defaultLabel: 'Rédiger un article',
    section: 'creation',
    keywords: ['écrire', 'rédiger', 'nouvel article', 'composer'],
    hotkey: 'c a',
    requiredPermission: 'media:create_articles',
    showInSidebar: false,
    showInCmdK: true,
  },
  {
    id: 'studio.import',
    scope: 'studio',
    path: routes.studio.import(),
    iconName: 'Users',
    defaultLabel: 'Importer son audience',
    section: 'growth',
    keywords: ['importer', 'import', 'migration', 'audience'],
    requiredPermission: 'subscribers:import_request',
    showInSidebar: false,
    showInCmdK: true,
  },
  {
    id: 'studio.onboarding',
    scope: 'studio',
    path: routes.studio.onboarding(),
    iconName: 'Compass',
    defaultLabel: 'Assistant de démarrage',
    section: 'navigation',
    keywords: ['démarrage', 'demarrage', 'onboarding'],
    showInSidebar: false,
    showInCmdK: true,
  },

  // ── Reader ─────────────────────────────────────────────────────────
  {
    id: 'reader.home',
    scope: 'reader',
    path: routes.feed.home(),
    iconName: 'Home',
    defaultLabel: 'Accueil',
    section: 'navigation',
    keywords: ['accueil', 'fil', 'home', 'feed'],
    hotkey: 'g h',
    showInSidebar: true,
    showInCmdK: true,
  },
  {
    id: 'reader.search',
    scope: 'reader',
    path: routes.feed.search(),
    iconName: 'Search',
    defaultLabel: 'Recherche',
    section: 'navigation',
    keywords: ['recherche', 'chercher', 'search'],
    hotkey: '/',
    showInSidebar: true,
    showInCmdK: true,
  },
  {
    id: 'reader.notifications',
    scope: 'reader',
    path: routes.feed.notifications(),
    iconName: 'Bell',
    defaultLabel: 'Notifications',
    section: 'navigation',
    keywords: ['notifications', 'alertes'],
    hotkey: 'g n',
    showInSidebar: true,
    showInCmdK: true,
  },
  {
    id: 'reader.messages',
    scope: 'reader',
    path: routes.feed.messages(),
    iconName: 'Mail',
    defaultLabel: 'Messages',
    section: 'navigation',
    keywords: ['messages', 'conversations', 'inbox'],
    hotkey: 'g m',
    showInSidebar: true,
    showInCmdK: true,
  },
  {
    id: 'reader.bookmarks',
    scope: 'reader',
    path: routes.feed.library('bookmarks'),
    iconName: 'Bookmark',
    defaultLabel: 'Bibliothèque',
    section: 'library',
    keywords: ['signets', 'bibliothèque', 'bookmarks', 'enregistrés'],
    hotkey: 'g b',
    showInSidebar: true,
    showInCmdK: true,
  },
  {
    id: 'reader.highlights',
    scope: 'reader',
    path: routes.feed.highlights(),
    iconName: 'Highlighter',
    defaultLabel: 'Surlignages',
    section: 'library',
    keywords: ['surlignages', 'annotations', 'highlights'],
    hotkey: 'g l',
    // Accessible depuis l'onglet de la bibliothèque et le Cmd+K : la sidebar
    // lecteur historique n'affiche qu'une entrée « Bibliothèque ».
    showInSidebar: false,
    showInCmdK: true,
  },
  {
    id: 'reader.ebooks',
    scope: 'reader',
    path: routes.feed.ebooks(),
    iconName: 'FileText',
    defaultLabel: 'Livres',
    section: 'library',
    keywords: ['ebooks', 'livres', 'bibliothèque'],
    showInSidebar: false,
    showInCmdK: true,
  },
  {
    id: 'reader.billing',
    scope: 'reader',
    path: routes.feed.billing(),
    iconName: 'Wallet',
    defaultLabel: 'Portefeuille',
    section: 'system',
    keywords: ['abonnement', 'paiement', 'facturation', 'billing'],
    showInSidebar: true,
    showInCmdK: true,
  },
  {
    id: 'reader.pricing',
    scope: 'reader',
    path: routes.feed.pricing(),
    iconName: 'Crown',
    defaultLabel: 'Abonnement Plus',
    section: 'system',
    keywords: ['abonnement', 'plus', 'offre', 'pricing', 'premium'],
    showInSidebar: true,
    showInCmdK: true,
  },
  {
    id: 'reader.settings',
    scope: 'reader',
    path: routes.feed.settings(),
    iconName: 'Settings',
    defaultLabel: 'Réglages',
    section: 'system',
    keywords: ['réglages', 'paramètres', 'compte', 'settings'],
    hotkey: 'g ,',
    showInSidebar: true,
    showInCmdK: true,
  },

  // ── Console admin ──────────────────────────────────────────────────
  ...ADMIN_SURFACES,

  // ── Application mobile ─────────────────────────────────────────────
  ...MOBILE_SURFACES,
];

function hasPermission(surface: SurfaceDescriptor, userPermissions: string[]): boolean {
  return !surface.requiredPermission || userPermissions.includes(surface.requiredPermission);
}

/** Surfaces affichées dans la sidebar d'un scope. */
export function getSidebarSurfaces(
  scope: AppSurfaceScope,
  userPermissions?: string[]
): SurfaceDescriptor[] {
  return PLATFORM_SURFACES.filter(
    (surface) =>
      surface.scope === scope &&
      surface.showInSidebar &&
      (userPermissions === undefined || hasPermission(surface, userPermissions))
  );
}

/** Surfaces proposées par la palette Cmd+K d'un scope. */
export function getCmdKSurfaces(
  scope: AppSurfaceScope,
  userPermissions?: string[]
): SurfaceDescriptor[] {
  return PLATFORM_SURFACES.filter(
    (surface) =>
      surface.scope === scope &&
      surface.showInCmdK &&
      (userPermissions === undefined || hasPermission(surface, userPermissions))
  );
}

/**
 * Nom de route expo-router d'une surface mobile. Un onglet sans `routeName`
 * est un manifeste invalide : on échoue au rendu plutôt que de monter un
 * onglet anonyme (`name=""`) ou de retomber silencieusement sur une route.
 */
export function requireRouteName(surface: SurfaceDescriptor): string {
  if (!surface.routeName) {
    throw new Error(`Surface mobile sans routeName : ${surface.id}`);
  }
  return surface.routeName;
}

/** Onglets mobiles d'une plateforme, dans l'ordre du manifeste. */
export function getMobileSurfaces(platform: 'native' | 'web'): SurfaceDescriptor[] {
  return PLATFORM_SURFACES.map((surface, index) => ({ surface, index }))
    .filter(
      ({ surface }) =>
        surface.scope === 'mobile' &&
        (platform === 'native' ? surface.showOnNative !== false : surface.showOnWeb !== false)
    )
    .sort((a, b) => {
      const orderA =
        (platform === 'native' ? a.surface.nativeOrder : a.surface.webOrder) ?? a.index;
      const orderB =
        (platform === 'native' ? b.surface.nativeOrder : b.surface.webOrder) ?? b.index;
      return orderA - orderB;
    })
    .map(({ surface }) => surface);
}

export interface StudioMobileSurfaceFilter {
  /** Type d'espace actif (`'personal'` masque `workspaceScope === 'media'`). */
  workspace?: 'personal' | 'media';
  /** Permissions média actives (ignorées hors espace média, parité Studio web). */
  userPermissions?: string[];
}

/**
 * Entrées du Hub Créateur mobile, dans l'ordre du manifeste.
 *
 * Sans filtre, renvoie le catalogue complet. En espace `'personal'`, masque
 * les surfaces réservées aux médias (`workspaceScope === 'media'`). En espace
 * `'media'` (ou si `userPermissions` est fourni sans `'personal'`), applique
 * `requiredPermission` à parité exacte avec le Studio web.
 */
export function getStudioMobileSurfaces(filter?: StudioMobileSurfaceFilter): SurfaceDescriptor[] {
  return MOBILE_STUDIO_SURFACES.filter((surface) => {
    if (surface.scope !== 'studio') return false;
    if (!filter) return true;
    if (filter.workspace === 'personal') {
      return surface.workspaceScope !== 'media';
    }
    if (filter.userPermissions !== undefined) {
      return hasPermission(surface, filter.userPermissions);
    }
    return true;
  });
}

/** Entrées de la console admin, dans l'ordre du manifeste. */
export function getAdminSurfaces(): SurfaceDescriptor[] {
  return PLATFORM_SURFACES.filter((surface) => surface.scope === 'admin');
}

/** Surfaces portant un raccourci clavier (pour l'aide et la résolution). */
export function getHotkeySurfaces(scope?: AppSurfaceScope): SurfaceDescriptor[] {
  return PLATFORM_SURFACES.filter(
    (surface) => Boolean(surface.hotkey) && (!scope || surface.scope === scope)
  );
}

interface SplitPath {
  pathname: string;
  search: string;
}

/** Sépare chemin / query / hash : `/library?tab=bookmarks#top`. */
function splitPath(value: string): SplitPath {
  const hashIndex = value.indexOf('#');
  const withoutHash = hashIndex >= 0 ? value.slice(0, hashIndex) : value;
  const searchIndex = withoutHash.indexOf('?');
  return searchIndex >= 0
    ? {
        pathname: withoutHash.slice(0, searchIndex),
        search: withoutHash.slice(searchIndex),
      }
    : { pathname: withoutHash, search: '' };
}

function pathMatches(surfacePath: string, pathname: string): boolean {
  if (pathname === surfacePath) return true;
  if (surfacePath === '/') return false;
  return pathname.startsWith(`${surfacePath}/`);
}

/**
 * Vérifie l'accès au chemin courant.
 *
 * - `?tab=` et `#ancre` sont ignorés pour la résolution, mais une correspondance
 *   exacte (query comprise) est prioritaire — `/library?tab=bookmarks` ne se
 *   confond donc pas avec `/library?tab=highlights` ;
 * - chemin inconnu du manifeste → true (il n'est pas gouverné ici) ;
 * - surface la plus spécifique retenue (chemin le plus long) ;
 * - refus uniquement si aucune surface correspondante n'est autorisée.
 */
export function canAccessSurfacePath(
  scope: AppSurfaceScope,
  pathname: string,
  userPermissions: string[]
): boolean {
  const target = splitPath(pathname);
  const scoped = PLATFORM_SURFACES.filter((surface) => surface.scope === scope);

  const exact = scoped.filter((surface) => {
    const split = splitPath(surface.path);
    return split.pathname === target.pathname && split.search === target.search;
  });
  if (exact.length > 0) return exact.some((surface) => hasPermission(surface, userPermissions));

  const candidates = scoped
    .filter((surface) => pathMatches(splitPath(surface.path).pathname, target.pathname))
    .sort((a, b) => splitPath(b.path).pathname.length - splitPath(a.path).pathname.length);

  if (candidates.length === 0) return true;

  const longest = splitPath(candidates[0].path).pathname.length;
  const mostSpecific = candidates.filter(
    (surface) => splitPath(surface.path).pathname.length === longest
  );
  return mostSpecific.some((surface) => hasPermission(surface, userPermissions));
}
