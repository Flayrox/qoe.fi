import type { ReaderProfile } from '@qoe/auth/reader-profile';

// =====================================================================
// 🧬 types.ts — Contrats de données partagés (web + mobile)
// =====================================================================
// Source de vérité pour les shapes échangés entre le client et l'API.
// - `ApiResponse<T>` : enveloppe générique paginée (utilisée par le feed,
//   les listes de notifications, etc.) — consommée par `useInfiniteFeed`.
// - `ThoughtData` : shape d'une « pensée » (post court) telle que servie par
//   l'API Go (`/v1/feed`, `/v1/thoughts`) et rendue par le mobile
//   (apps/mobile/src/features/feed/thought-card.tsx).
// ⚠️ Toute évolution de la réponse Go doit se refléter ici pour rester
//    type-safe bout-en-bout (Prisma → Go → client → mobile).
//
// ⚠️ L'API Go renvoie des **FeedSlice** (avec targetPost imbriqué) sur le
//    feed, et des **Thought** (avec viewerLiked/viewerReposted) sur les
//    endpoints posts. Les deux shapes sont documentées ci-dessous ; le contrat
//    HTTP partiel est dans docs/openapi/app-api.yaml.
// =====================================================================

export type ApiResponse<T> = {
  success?: boolean;
  data: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  } | null;
  meta: {
    page?: number;
    cursor: string | null;
    hasMore: boolean;
    total?: number;
  };
};

// ─────────────────────────────────────────────────────────────────────
// Feed (shapes exactes de l'API Go — apps/api/internal/modules)
// ─────────────────────────────────────────────────────────────────────

/** Auteur dénormalisé d'une pensée (shape Go `Author`). */
/**
 * Droits d'action calculés par Go sur une pensée pour le viewer courant.
 * Le front les consomme tels quels : plus de `currentUserId === author.id`.
 */
export interface PostCapabilities {
  canReply: boolean;
  /** "" | "blocked" | "subscribers_only" | "following_only" | "mentioned_only" */
  replyLockReason: string;
  canDelete: boolean;
  canPin: boolean;
  canHideReply: boolean;
  canReport: boolean;
  canMuteAuthor: boolean;
  canBlockAuthor: boolean;
  isSelf: boolean;
}

/** Droits d'action calculés par Go sur un article hydraté. */
export interface ArticleCapabilities {
  canComment: boolean;
  canAnnotate: boolean;
  canBookmark: boolean;
  canReport: boolean;
  canMuteAuthor: boolean;
  canBlockAuthor: boolean;
  isSelf: boolean;
}

export interface FeedAuthor {
  id: string;
  name: string | null;
  username: string | null;
  logoUrl: string | null;
  isCertified: boolean;
  /** Nature publique du compte (PERSONAL | MEDIA) — décide de l'avatar. */
  type?: 'PERSONAL' | 'MEDIA' | string | null;
  /** Le viewer suit-il la publication de l'auteur ? (état réel, GO 2026) */
  isFollowing?: boolean;
  /** L'auteur est-il en sourdine pour le viewer ? */
  isMuted?: boolean;
  /** Blocage dans un sens ou l'autre entre viewer et auteur. */
  isBlocked?: boolean;
}

/** Pièce jointe d'une pensée (shape Go `Attachment`). */
export interface FeedAttachment {
  id: string;
  thoughtId: string;
  type: string;
  url: string;
  altText: string | null;
  width: number | null;
  height: number | null;
  order: number;
}

/** Option de sondage avec score calculé. */
export interface FeedPollOption {
  id: string;
  text: string;
  order: number;
  voteCount: number;
  percentage: number;
}

/** Sondage formaté (miroir de formatPollData TS / Go `Poll`). */
export interface FeedPoll {
  id: string;
  thoughtId: string;
  expiresAt: string;
  isExpired: boolean;
  totalVotes: number;
  userVotedOptionId: string | null;
  options: FeedPollOption[];
}

/** Compteurs (`_count` de Prisma). */
export interface FeedCounts {
  likes: number;
  replies: number;
  reposts: number;
}

/** Auteur de l'article cité (miroir Go `QuotedAuthor`). */
export interface QuotedAuthor {
  id: string;
  name: string | null;
  username: string | null;
  logoUrl: string | null;
  isCertified: boolean;
  type?: 'PERSONAL' | 'MEDIA' | string | null;
}

/** Publisher de l'article cité (miroir Go `QuotedPublisher`). */
export interface QuotedPublisher {
  id: string;
  name: string;
  slug: string;
  subdomain: string | null;
  customDomain: string | null;
  type: string;
  logoUrl: string | null;
  isCertified: boolean;
}

/**
 * Contexte du passage cité, résolu côté serveur contre le texte canonique
 * de l'article (miroir Go `QuoteContext`) — la carte n'a plus à stripper
 * le HTML ni à re-chercher l'extrait. `start`/`end` sont des offsets en
 * code points dans le texte canonique + `sha` (empreinte) : prêts pour les
 * deep-links (tranche 6-b).
 */
export interface QuoteContext {
  before: string;
  highlight: string;
  after: string;
  start: number;
  end: number;
  sha: string;
}

/** Article cité par une pensée (miroir Go `QuotedArticle`). */
export interface QuotedArticle {
  id: string;
  title: string;
  slug: string;
  isPremium: boolean;
  quoteContext: QuoteContext | null;
  publisher: QuotedPublisher;
  author: QuotedAuthor;
}

/**
 * Annotation citée par une pensée (miroir Go `QuotedAnnotation`).
 * Snapshot écrit par le serveur au moment de la publication : la note, le
 * passage annoté et son auteur sont figés — une citation ne change pas
 * quand l'annotation d'origine est modifiée.
 */
export interface QuotedAnnotation {
  id: string;
  note: string;
  excerpt: string;
  quoteOrdinal: number;
  canonicalStart?: number | null;
  canonicalEnd?: number | null;
  contentSha?: string | null;
  reader: {
    id: string;
    name: string | null;
    username: string | null;
    logoUrl: string | null;
    type?: 'PERSONAL' | 'MEDIA' | string | null;
  };
}

/**
 * Pensée complète telle que servie dans le feed (shape Go `FeedPost`).
 * ⚠️ `liked`/`reposted` = état du viewer ; `author` n'a PAS de subdomain.
 */
export interface FeedPost {
  id: string;
  content: string;
  authorId: string;
  createdAt: string;
  tags: string[];
  imageUrl: string | null;
  likeCount: number;
  repostCount: number;
  replyCount: number;
  parentId: string | null;
  /** Le parent existe mais est masqué (compte bloqué, supprimé ou filtré). */
  parentUnavailable?: boolean;
  parentUnavailableReason?: 'blocked' | 'deleted' | 'unavailable' | string | null;
  rootId: string | null;
  repostId: string | null;
  replyRestriction: string;
  isPinned: boolean;
  isHiddenByAuthor: boolean;
  // `omitempty` côté Go → absents quand null, d'où l'optionnalité.
  quotedExcerpt?: string | null;
  quotedAnnotation?: QuotedAnnotation | null;
  quotedArticle?: QuotedArticle | null;
  /** Article commenté quand ce post est un commentaire (L41/L44). */
  rootArticleId?: string | null;
  rootArticle?: QuotedArticle | null;
  /** Explication de recommandation ou de tombstone (L43). */
  why?: string;
  author: FeedAuthor;
  parent: FeedPost | null;
  repost: FeedPost | null;
  attachments: FeedAttachment[];
  poll: FeedPoll | null;
  likes: Array<{ userId: string }>;
  reposts: Array<{ id: string; userId: string }>;
  _count: FeedCounts;
  liked: boolean;
  reposted: boolean;
  /** Droits calculés par Go (jamais devinés côté React). */
  capabilities?: PostCapabilities;
}

/**
 * Élément du feed : une « slice » de conversation (miroir de FeedSlice TS
 * et de buildFeedSlices). C'est CE QUE RENVOIE réellement `/v1/feed`.
 */
export interface FeedSlice {
  id: string;
  rootPost: FeedPost | null;
  parentPost: FeedPost | null;
  targetPost: FeedPost;
  isIncompleteThread: boolean;
  hiddenIntermediateCount: number;
  /** Réponse dont le parent est bloqué/supprimé : placeholder, jamais le contenu. */
  parentUnavailable?: boolean;
  parentUnavailableReason?: 'blocked' | 'deleted' | 'unavailable' | string;
}

/** Contexte de réponse d'un FeedItem (max deux niveaux côté rendu). */
export interface FeedReplyContext {
  root: FeedPost | null;
  article?: QuotedArticle | null;
  parent: FeedPost | null;
  grandparentAuthor?: FeedAuthor | null;
}

/** Raison de présence d'un item : jamais recalculée côté React. */
export interface FeedItemReason {
  type: 'repost' | 'pin' | 'article_repost';
  by: FeedAuthor;
  at: string;
}

/**
 * Contrat de lecture unifié (Go `posts.FeedItem`) : le post effectif, son
 * contexte de réponse, la raison de sa présence et l'explication serveur.
 * Le transport paginé reste `FeedSlice` pour compatibilité mobile.
 */
export interface FeedItem {
  post: FeedPost;
  reply?: FeedReplyContext;
  reason?: FeedItemReason;
  why?: string;
}

/** Réponse paginée du feed (shape Go `FeedResult`). */
export interface FeedResult {
  items: FeedSlice[];
  nextCursor: string | null;
  hasMore: boolean;
}

/**
 * Shape `Thought` de l'API Go (GET /v1/posts/{id}, POST /v1/posts...).
 * ✅ AOÛT 2026 : unifiée — le Go renvoie désormais un `FeedPost` complet
 *    (liked/reposted, `_count`, parent, repost, attachments, poll,
 *    author.isFollowing) pour TOUS les endpoints. `Thought` est un alias
 *    de `FeedPost` : plus de double shape à normaliser côté mobile.
 */
export type Thought = FeedPost;

/** Utilisateur listé sur un post (likes / reposts). */
export interface EngagementUser {
  id: string;
  name: string | null;
  username: string | null;
  logoUrl: string | null;
  isCertified: boolean;
  followedAt: string;
}

/** Page d'engagement (likes / reposts) paginée. */
export interface EngagementPage {
  items: EngagementUser[];
  nextCursor: string;
  hasMore: boolean;
}

/** Page de citations d'un post (posts avec repostId + texte). */
export interface QuotesPage {
  items: FeedPost[];
  nextCursor: string;
  hasMore: boolean;
}

/** Utilisateur listé dans les abonnés/abonnements d'un profil. */
export interface FollowActor {
  id: string;
  /** Publisher personnelle de l'acteur — cible de l'endpoint follow. */
  publisherId: string | null;
  name: string | null;
  username: string | null;
  logoUrl: string | null;
  isCertified: boolean;
  followedAt: string;
  viewerFollows: boolean;
}

/** Page d'abonnés/abonnements paginée. */
export interface FollowPage {
  items: FollowActor[];
  nextCursor: string;
  hasMore: boolean;
}

/** Fil de discussion : pensée cible + réponses (shape Go `ThreadPost`). */
export type ThreadData = FeedPost & { replies: FeedPost[] };

// ─────────────────────────────────────────────────────────────────────
// Profils (shape Go /v1/users/me et /v1/users/{username})
// ─────────────────────────────────────────────────────────────────────

/** Profil courant (GET /v1/users/me) — enveloppé `data`. */
export interface MyProfileData {
  id: string;
  email: string;
  username: string | null;
  name: string | null;
  role: string;
  isCertified: boolean;
  isShadowbanned: boolean;
  isSuspended: boolean;
  suspendReason: string | null;
  forceStandardTheme: boolean;
  onboardingText: string | null;
  logoUrl: string | null;
  publisherId: string | null;
  advancedSettingsMode: boolean;
  hasCompletedOnboarding: boolean;
  apiAccessStatus: string;
  apiApplicationReason: string | null;
  walletBalanceCents: number;
  createdAt: string;
  updatedAt: string;
  stats: { followingCount: number; followersCount: number };
}

/** Profil public d'une publication (GET /v1/users/{username}). */
export interface PublicProfileData {
  id: string;
  /** User propriétaire de la publication (isOwnProfile côté client). */
  ownerUserId: string | null;
  name: string | null;
  slug: string;
  subdomain: string | null;
  customDomain: string | null;
  heroText: string | null;
  onboardingText?: string | null;
  logoUrl: string | null;
  headerImageUrl: string | null;
  website?: string | null;
  supportUrl?: string | null;
  socialLinks?: Array<{ platform: string; url: string }> | null;
  isCertified: boolean;
  isFollowing: boolean;
  /** Demande de follow en attente (compte PRIVATE). */
  followRequested?: boolean;
  /** Visibilité effective du profil (défaut PUBLIC). */
  profileVisibility?: 'PUBLIC' | 'FOLLOWERS' | 'PRIVATE';
  isPrivate?: boolean;
  /** false = contenu du profil masqué au viewer (privé ou abonnés uniquement). */
  canViewContent?: boolean;
  pronouns?: string | null;
  createdAt: string;
  type: 'PERSONAL' | 'MEDIA';
  _count: { followers: number; following: number; articles: number };
}

// ─────────────────────────────────────────────────────────────────────
// Articles (shape Go lecture publique /v1/articles/{slug})
// ─────────────────────────────────────────────────────────────────────

/** Article lu publiquement (paywall tronqué côté serveur). */
export interface ArticleData {
  id: string;
  title: string;
  slug: string;
  shortCode?: string | null;
  content: string;
  isTruncated: boolean;
  accessGranted: boolean;
  visibility: 'PUBLIC' | 'MEMBERS_ONLY' | 'PAID_SUBSCRIBERS' | 'TIER_SPECIFIC';
  readingTime: number;
  isPremium: boolean;
  imageUrl?: string | null;
  coverAlt?: string;
  seoDescription?: string | null;
  createdAt: string;
  updatedAt: string;
  originArticleId?: string | null;
  canonicalType?: string;
  isAuthorSovereignCopy?: boolean;
  canonicalUrl?: string | null;
  originPublisher?: {
    id: string;
    name: string;
    slug: string;
    subdomain?: string | null;
    logoUrl?: string | null;
    customDomain?: string | null;
    type?: string;
  } | null;
  paywallMeta: unknown | null;
  category: { id: string; name: string; slug: string } | null;
  author: { id: string; name: string | null; username: string | null; logoUrl: string | null };
  publisher: {
    id: string;
    name: string;
    slug: string;
    subdomain: string | null;
  } | null;
}

// ─────────────────────────────────────────────────────────────────────
// Highlights & annotations (shape Go /v1/articles/{id}/highlights)
// ─────────────────────────────────────────────────────────────────────

/** Auteur d'un surlignage ou d'un commentaire d'annotation. */
export interface HighlightAuthor {
  id: string;
  name: string | null;
  username: string | null;
  logoUrl: string | null;
  /** Nature publique du compte (PERSONAL | MEDIA) — décide de l'avatar. */
  type?: 'PERSONAL' | 'MEDIA' | string | null;
}

/** Surlignage d'article (shape Go `Highlight`). */
export interface Highlight {
  id: string;
  text: string;
  note: string | null;
  isPublic: boolean;
  isOfficial: boolean;
  upvotesCount: number;
  readerId: string;
  articleId: string;
  createdAt: string;
  reader: HighlightAuthor;
  viewerUpvoted: boolean;
  commentsCount: number;
  /**
   * Occurrence (0-based) du passage cité dans l'article (ancrage inline).
   * Dédoublonnage quand le même texte apparaît plusieurs fois
   * (modules/creator/api_highlights.go).
   */
  quoteOrdinal: number;
  /**
   * Ancre canonique (tranche 0/1) : offsets [start,end) en code points dans
   * `document.text` du document canonique, `contentSha` = version du doc.
   * Additifs — absents sur les surlignages créés avant la migration.
   */
  canonicalStart?: number;
  canonicalEnd?: number;
  contentSha?: string;
}

// ─────────────────────────────────────────────────────────────────────
// Document canonique (contrat GET /v1/articles/{id}/document)
// ─────────────────────────────────────────────────────────────────────
// Source unique de vérité du contrat (web + mobile) : les blocs
// typographiques + le texte canonique plat + les fenêtres par segment
// (offsets en code points). Ré-exporté par
// `packages/ui/src/annotations/canonical-document.ts`.

/** Type de bloc typographique du document canonique. */
export type CanonicalBlockKind =
  'p' | 'h1' | 'h2' | 'h3' | 'h4' | 'blockquote' | 'code' | 'list' | 'img' | 'hr';

/** Style inline sur [start,end) du texte normalisé d'un bloc/item. */
export interface CanonicalInlineSpan {
  start: number;
  end: number;
  style: 'bold' | 'italic' | 'underline' | 'strike' | 's' | 'code' | 'link' | string;
  href?: string;
}

/** Marque officielle du créateur (mark data-annotation-note) sur [start,end). */
export interface CanonicalSpan {
  start: number;
  end: number;
  note?: string;
}

export interface CanonicalListItem {
  text: string;
  inline?: CanonicalInlineSpan[];
}

export interface CanonicalBlock {
  kind: CanonicalBlockKind;
  text?: string;
  items?: CanonicalListItem[];
  ordered?: boolean;
  indent?: boolean;
  dropCap?: boolean;
  src?: string;
  alt?: string;
  spans?: CanonicalSpan[];
  inline?: CanonicalInlineSpan[];
}

/** Segment mesurable : un bloc texte ou un item de liste. */
export interface CanonicalSegment {
  blockIdx: number;
  itemIdx: number;
  text: string;
  start: number;
  end: number;
}

export interface CanonicalDocument {
  blocks: CanonicalBlock[];
  segments: CanonicalSegment[];
  text: string;
  sha: string;
}

/** Commentaire d'annotation attaché à un surlignage. */
export interface AnnotationComment {
  id: string;
  content: string;
  createdAt: string;
  highlightId: string;
  author: HighlightAuthor;
}

/** Surlignage du lecteur avec l'article associé (bibliothèque). */
export interface MyHighlight {
  id: string;
  text: string;
  note: string | null;
  isPublic: boolean;
  isOfficial: boolean;
  upvotesCount: number;
  readerId: string;
  articleId: string;
  createdAt: string;
  articleTitle: string;
  articleSlug: string;
  publisherId: string;
  publisherName: string;
  publisherSlug: string;
}

// ─────────────────────────────────────────────────────────────────────
// Historique de lecture (shape Go /v1/me/reading-history)
// ─────────────────────────────────────────────────────────────────────

export interface ReadingHistoryPublisher {
  id: string;
  name: string;
  slug: string;
  subdomain: string | null;
}

export interface ReadingHistoryArticle {
  id: string;
  title: string;
  slug: string;
  imageUrl: string | null;
  readingTime: number;
  createdAt: string;
  publisher: ReadingHistoryPublisher | null;
}

/** Session de lecture dédupliquée par article (la plus récente), avec son article. */
export interface ReadingHistoryItem {
  id: string;
  source: string;
  status: string;
  scrollDepth: number;
  dwellSeconds: number;
  createdAt: string;
  article: ReadingHistoryArticle;
}

export interface ReadingHistoryResult {
  sessions: ReadingHistoryItem[];
  count: number;
}

/** Article recommandé sémantiquement (shape Go `/v1/articles/{id}/similar`). */
export interface SimilarArticle {
  id: string;
  title: string;
  slug: string;
  isPremium: boolean;
  readingTime: number;
  createdAt: string;
  publisherId: string;
  authorId: string;
  authorName: string | null;
  authorUsername: string | null;
  authorLogo: string | null;
  publisherName: string | null;
  score: number;
}

/** Réponse de l'endpoint articles similaires. */
export interface SimilarArticlesResult {
  items: SimilarArticle[];
}

/** Article du feed mobile (shape Go `FeedArticle` — miroir ArticleCard web). */
export interface FeedArticle {
  id: string;
  title: string;
  slug: string;
  content: string;
  imageUrl?: string | null;
  isPremium: boolean;
  visibility: string;
  readingTime: number;
  createdAt: string;
  publisherId: string;
  author: {
    id: string;
    name: string | null;
    username: string | null;
    logoUrl: string | null;
    isCertified: boolean;
    type?: 'PERSONAL' | 'MEDIA' | string | null;
  };
  publisher: {
    id: string;
    name: string;
    slug: string;
    subdomain: string | null;
    logoUrl: string | null;
    type: string;
  };
  category: { id: string; name: string; slug: string } | null;
}

/** Réponse paginée du feed d'articles (shape Go `ArticleFeedResult`). */
export interface ArticleFeedResult {
  items: FeedArticle[];
  nextCursor: string | null;
  hasMore: boolean;
}

// ─────────────────────────────────────────────────────────────────────
// Réglages (settings lecteur — GET/PATCH /v1/me/profile,
// /v1/settings/preferences, /v1/notifications/preferences)
// ─────────────────────────────────────────────────────────────────────

/** Profil lecteur (GET /v1/me) — alias de la shape canonique `@qoe/auth`. */
export type ReaderProfileData = ReaderProfile;

/** Corps de PATCH /v1/me/profile (tous champs optionnels). */
export interface MyProfileUpdateInput {
  name?: string;
  username?: string;
  onboardingText?: string | null;
  logoUrl?: string | null;
  pronouns?: string | null;
  readingLanguages?: string[];
}

/** Corps de PATCH /v1/settings/profile (champs créateur, sans publisherId). */
export interface PublisherProfileUpdateInput {
  name?: string | null;
  heroText?: string | null;
  headerImageUrl?: string | null;
  logoUrl?: string | null;
}

/** Préférences lecteur (shape Go `UserSettings` — GET/PATCH /v1/settings/preferences). */
export interface UserSettingsData {
  id: string;
  userId: string;
  profileVisibility: 'PUBLIC' | 'FOLLOWERS' | 'PRIVATE';
  allowMentions: boolean;
  allowCollaborationInvites: boolean;
  showSensitiveContent: boolean;
  likeVisibility: 'PUBLIC' | 'PRIVATE';
  autoplayMedia: boolean;
  reduceMotion: boolean;
  highContrast: boolean;
  fontScale: number;
  defaultFeed: 'FOLLOWING' | 'DISCOVER';
  createdAt: string;
  updatedAt: string;
}

/** Patch partiel validé par le Go (seules ces clés sont acceptées). */
export type UserSettingsPatch = Partial<
  Pick<
    UserSettingsData,
    | 'profileVisibility'
    | 'allowMentions'
    | 'allowCollaborationInvites'
    | 'showSensitiveContent'
    | 'likeVisibility'
    | 'autoplayMedia'
    | 'reduceMotion'
    | 'highContrast'
    | 'fontScale'
    | 'defaultFeed'
  >
>;

/** Préférences de notifications — les 14 clés persistées par le Go `Preferences`. */
export interface NotificationPreferenceFlags {
  emailEnabled?: boolean;
  emailLikes: boolean;
  pushLikes: boolean;
  emailReplies: boolean;
  pushReplies: boolean;
  emailComments: boolean;
  pushComments: boolean;
  emailMentions: boolean;
  pushMentions: boolean;
  emailFollows: boolean;
  pushFollows: boolean;
  emailReposts: boolean;
  pushReposts: boolean;
  emailMedia: boolean;
  pushMedia: boolean;
  emailCollaborations: boolean;
  pushCollaborations: boolean;
}

export type NotificationPrefsPatch = Partial<NotificationPreferenceFlags>;

/** Utilisateur listé dans les contrôles sociaux (bloqués / masqués). */
export interface SocialControlUser {
  id: string;
  username: string | null;
  name: string | null;
  logoUrl: string | null;
}

/** Demande de suppression de compte (GET/POST/DELETE /v1/me/account-deletion-request). */
export interface DeletionRequestData {
  id: string;
  status: string;
  requestedAt: string;
}

/** Session OAuth active (GET /v1/me/sessions). */
export interface AccountSessionData {
  id: string;
  clientId: string;
  scopes: string[];
  createdAt: string;
  expiresAt: string;
  lastUsedAt?: string;
  current: boolean;
}

/** Article sauvegardé (bibliothèque, shape Go `BookmarkItem`). */
export interface BookmarkItem {
  bookmarkId: string;
  bookmarkedAt: string;
  articleId: string;
  articleTitle: string;
  articleSlug: string;
  readingTime: number;
  isPremium: boolean;
  articleCreatedAt: string;
  publisherId: string;
  publisherName: string;
  publisherSlug: string;
  subdomain: string | null;
  author: HighlightAuthor;
}

// ─────────────────────────────────────────────────────────────────────
// Notifications (shape Go /v1/notifications)
// ─────────────────────────────────────────────────────────────────────

export interface NotificationSender {
  id: string;
  name: string | null;
  username: string | null;
  logoUrl: string | null;
  isCertified: boolean;
  /** Nature publique du compte (PERSONAL | MEDIA) — décide de l'avatar. */
  type?: 'PERSONAL' | 'MEDIA' | string | null;
}

export interface NotificationThoughtRef {
  id: string;
  content: string;
  createdAt: string;
}

export interface NotificationArticleRef {
  id: string;
  title: string;
  slug: string;
}

export type NotificationType =
  | 'LIKE'
  | 'REPLY'
  | 'REPOST'
  | 'FOLLOW'
  | 'MENTION'
  | 'COMMENT'
  | 'MEDIA_INVITE'
  | 'MEDIA_MEMBER_JOINED';

export interface AppNotification {
  id: string;
  type: NotificationType;
  isRead: boolean;
  createdAt: string;
  thoughtId: string | null;
  articleId: string | null;
  /** Publication liée à la cible (id requis par le lecteur d'article mobile). */
  publisher?: { id: string; name: string | null; slug: string | null } | null;
  /** Lien serveur prêt à suivre (avec ?ws=<mediaId> si la cible est un média). */
  url?: string | null;
  thought: NotificationThoughtRef | null;
  article: NotificationArticleRef | null;
  senders: NotificationSender[];
  totalCount: number;
}

export interface NotificationResult {
  notifications: AppNotification[];
  nextCursor: string;
}

// ─────────────────────────────────────────────────────────────────────
// Messagerie directe (shape Go /v1/conversations — tranche 1)
// ─────────────────────────────────────────────────────────────────────

/** Autre participant d'une conversation directe. */
export interface ConversationParticipant {
  id: string;
  name: string | null;
  username: string | null;
  logoUrl: string | null;
  isCertified: boolean;
}

/** Dernier message d'une conversation (aperçu liste). */
export interface ConversationLastMessage {
  id: string;
  content: string;
  senderId: string;
  createdAt: string;
}

/** Conversation directe (shape Go `Conversation`). */
export interface Conversation {
  id: string;
  participant: ConversationParticipant;
  /** Messages non lus reçus (les siens ne comptent jamais). */
  unreadCount: number;
  lastReadAt: string | null;
  lastMessage: ConversationLastMessage | null;
  createdAt: string;
}

/** Message direct (shape Go `Message`). */
export interface DirectMessage {
  id: string;
  senderId: string;
  content: string;
  createdAt: string;
  /** Ordre total d'insertion (stable même à la même milliseconde).
   *  Absent des messages optimistes locaux, fourni par le serveur. */
  seq?: number;
  /** Pièce jointe image optionnelle (URL d'upload modéré). */
  attachmentUrl?: string | null;
}

/** Page de messages ascendants (pagination arrière par curseur total `seq`). */
export interface MessagePage {
  messages: DirectMessage[];
  hasMore: boolean;
  /** Curseur total de la page suivante (le plus ancien `seq` de la page). */
  nextCursor?: number;
}

/** 📰 DTO Publisher (identité brand polymorphe : personnel OU média). */
export interface PublisherDTO {
  id: string;
  type: 'PERSONAL' | 'MEDIA';
  name: string | null;
  slug: string;
  username: string | null; // Alias de slug (compat feed)
  subdomain: string | null;
  customDomain: string | null;
  logoUrl: string | null;
  heroText: string | null;
  bio?: string | null;
  isCertified?: boolean;
}

/** 👤 Contributeur d'article (byline « Par Sophie • Médium »). */
export interface ArticleContributorDTO {
  id: string;
  name: string | null;
  username: string | null;
  logoUrl: string | null;
  isCertified?: boolean;
  role?: string;
  order?: number;
  isVisible?: boolean;
  consentStatus?: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'WITHDRAWN' | 'REVOKED' | string;
  categoryId?: string | null;
  categorySlug?: string | null;
}

export interface CreatorProfileDTO {
  id: string;
  name: string | null;
  username: string | null;
  subdomain: string | null;
  customDomain: string | null;
  logoUrl: string | null;
  heroText: string | null;
  isCertified?: boolean;
  type?: 'PERSONAL' | 'MEDIA';
  authorName?: string | null;
  journalist?: ArticleContributorDTO | null;
  coAuthors?: ArticleContributorDTO[];
  contributors?: ArticleContributorDTO[];
}

/** 📚 DTO Article de Feed (contrat web des pages lecteur). */
export interface FeedArticleDTO {
  id: string;
  title: string;
  slug: string;
  content: string;
  imageUrl?: string | null;
  published: boolean;
  isPremium: boolean;
  readingTime: number;
  createdAt: Date | string;
  author: CreatorProfileDTO;
  category: { name: string } | null;
  tags?: string[];
  contributors?: ArticleContributorDTO[];
  likesCount?: number;
  repliesCount?: number;
  liked?: boolean;
  capabilities?: ArticleCapabilities;
}

/** 🔗 Lien de navigation d'un tenant (hiérarchique). */
export interface NavigationItem {
  id: string;
  label: string;
  url: string | null;
  order: number;
  isExternal: boolean;
  publisherId: string;
  parentId: string | null;
  children?: NavigationItem[];
}

/** 🌐 Lien réseau social d'un tenant. */
export interface SocialLink {
  id: string;
  platform: string;
  url: string;
  order: number;
  publisherId: string;
}

// ─────────────────────────────────────────────────────────────────────
// Legacy (web) — conservé pour compatibilité
// ─────────────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────
// Parité mobile : commentaires d'article, recherche, découverte,
// consentement, demandes d'abonnement, documents légaux
// ─────────────────────────────────────────────────────────────────────

/** Auteur dénormalisé d'un commentaire (nil sur un tombstone). */
export interface ArticleCommentAuthor {
  id: string;
  name: string | null;
  username: string | null;
  logoUrl: string | null;
  isCertified?: boolean;
}

/** Commentaire / réponse d'article tel que rendu par l'API Go. */
export interface ArticleCommentItem {
  id: string;
  parentId?: string | null;
  rootId?: string | null;
  content: string;
  createdAt: string;
  updatedAt?: string;
  tombstone?: boolean;
  tombstoneReason?: string;
  why?: string;
  replyCount?: number;
  likeCount?: number;
  repostCount?: number;
  author: ArticleCommentAuthor | null;
}

/** Page de fil (commentaires de niveau 1 ou réponses d'un commentaire). */
export interface CommentsPage {
  items: ArticleCommentItem[];
  nextCursor: string;
  hasMore: boolean;
  totalCount: number;
}

/** Choix de traceurs du lecteur (GET/PATCH /v1/settings/consent). */
export interface ConsentPreferencesData {
  analytics: boolean;
  personalization: boolean;
  marketing: boolean;
  version: string;
  /** Vide quand aucune décision n'a été enregistrée côté serveur. */
  updatedAt?: string;
}

/** Demande d'abonnement en attente (compte privé). */
export interface FollowRequestItem {
  id: string;
  requestId: string;
  publisherId: string | null;
  name: string | null;
  username: string | null;
  logoUrl: string | null;
  isCertified: boolean;
  requestedAt: string;
}

export interface FollowRequestsPage {
  items: FollowRequestItem[];
  hasMore: boolean;
  nextCursor?: string | number | null;
}

/** Document légal publié (sommaire public, sans corps). */
export interface LegalDocumentSummary {
  id: string;
  slug: string;
  category: string;
  audience: string;
  requiresAcceptance: boolean;
  version: string;
  versionId: string;
  locale: string;
  title: string;
  summary: string;
  updatedAt?: string | null;
}

export interface LegalDocumentFull extends LegalDocumentSummary {
  body: string;
}

/** Session de lecture envoyée à Go (POST /v1/tracking/reading-session). */
export interface ReadingSessionInput {
  articleId: string;
  source?: 'feed' | 'subdomain' | 'public_profile' | 'direct';
  status: 'BOUNCE' | 'SKIM' | 'READ_PARTIAL' | 'READ_COMPLETE';
  scrollDepth?: number;
  dwellSeconds?: number;
  readingTimeMinutes?: number;
  hostname?: string | null;
  referrerUsername?: string | null;
}

export interface ThoughtData {
  /** ID UUID de la pensée (canonical id ; un repost pointe vers la pensée d'origine). */
  id: string;
  content: string;
  authorId: string;
  author: {
    id: string;
    username: string | null;
    name: string | null;
    subdomain: string | null;
    customDomain?: string | null;
    logoUrl?: string | null;
    isCertified?: boolean;
    type?: 'PERSONAL' | 'MEDIA' | string | null;
  };
  createdAt: string;
  likeCount: number;
  repostCount: number;
  replyCount: number;
  liked?: boolean;
  isLiked?: boolean;
  reposted?: boolean;
  isReposted?: boolean;
  triggerWarning?: string | null;
  imageUrl?: string | null;
}

// ─────────────────────────────────────────────────────────────────────
// Studio créateur (JWT) — articles, agenda, audience, revenus, médias
// ─────────────────────────────────────────────────────────────────────

export interface StudioCategory {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  parentId?: string | null;
  isDefault?: boolean;
  articlesCount?: number;
}

export interface StudioArticle {
  id: string;
  title: string;
  slug: string;
  content?: string;
  liveContent?: string | null;
  draftContent?: string | null;
  hasUnpublishedChanges?: boolean;
  status: string;
  published: boolean;
  scheduledAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
  isPremium?: boolean;
  readingTime?: number;
  categoryId?: string | null;
  category?: { id?: string; name: string; slug?: string } | null;
  imageUrl?: string | null;
  coverAlt?: string;
  coverDecorative?: boolean;
  seoTitle?: string | null;
  seoDescription?: string | null;
  language?: string;
  publisherId?: string;
  authorId?: string;
  views?: number;
  viewsUnique?: number;
  commentsCount?: number;
  allowComments?: boolean;
  allowPublicAnnotations?: boolean;
  allowDownload?: boolean;
  canEdit?: boolean;
  author?: {
    id: string;
    name: string | null;
    username: string | null;
    logoUrl?: string | null;
    isCertified?: boolean;
    type?: string;
  };
  publisher?: {
    id: string;
    name: string;
    slug?: string;
    subdomain?: string | null;
    type?: string;
  } | null;
}

export interface StudioArticleInput {
  id?: string;
  publisherId?: string;
  title?: string;
  content?: string;
  contentFormat?: 'markdown' | 'html';
  slug?: string;
  imageUrl?: string | null;
  coverAlt?: string;
  coverDecorative?: boolean;
  categoryId?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  language?: string;
  published?: boolean;
  status?: string;
  scheduledAt?: string | null;
  isPremium?: boolean;
  allowComments?: boolean;
  allowPublicAnnotations?: boolean;
  allowDownload?: boolean;
  readingTime?: number;
  activePublisherId?: string;
  sendEmail?: boolean;
  emailSubject?: string;
  emailPreviewText?: string;
}

export interface StudioArticleCapabilities {
  isMedia: boolean;
  canPublish: boolean;
  canSubmit: boolean;
  canReview: boolean;
  role: string | null;
  workspaceName: string | null;
}

export interface StudioDashboardArticle {
  id: string;
  title: string;
  published: boolean;
  updatedAt: string;
  categoryName: string | null;
  imageUrl?: string | null;
  readingTime?: number;
  authorName?: string | null;
  publisherName?: string;
  publisherType?: 'PERSONAL' | 'MEDIA';
  relation?: string;
}

export interface StudioDashboardData {
  publicationWebsiteId: string;
  publishedCount: number;
  subscribersCount: number;
  premiumSubscribersCount: number;
  mrrCents: number;
  recentArticles: StudioDashboardArticle[];
  draftArticles: StudioDashboardArticle[];
  scheduledArticles?: {
    id: string;
    title: string;
    scheduledAt: string;
    imageUrl?: string | null;
  }[];
  scheduledThoughts: { id: string; content: string; scheduledAt: string }[];
  latestPublishedArticle: {
    id: string;
    title: string;
    readingTime: number;
    categoryName: string | null;
    _count: { bookmarks: number; highlights: number; letters: number };
  } | null;
  pageviews30d: number;
  visitors30d: number;
}

export interface StudioAgendaItem {
  id: string;
  kind: string;
  state: string;
  title: string;
  excerpt?: string;
  date: string;
  scheduledAt?: string | null;
  publishedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
  publisherId?: string;
  publisherName?: string;
  publisherType?: string;
  status?: string;
  notes?: string | null;
  dueAt?: string | null;
}

export interface StudioAgendaPayload {
  items: StudioAgendaItem[];
  publications: { id: string; name: string; type: string }[];
  preferences: {
    publisherId?: string;
    timezone: string;
    weekStart: number;
    defaultView: string;
  };
}

export interface StudioBillingTier {
  id: string;
  name: string;
  description: string;
  monthlyPriceCents: number;
  yearlyPriceCents: number | null;
  stripePriceIdMonthly: string;
  stripePriceIdYearly: string;
  publisherId: string;
}

export interface StudioConnectStatus {
  connected: boolean;
  configured: boolean;
  stripeAccountId?: string;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
  requirementsDue: string[];
}

export interface StudioCreatorEarnings {
  publisherId: string;
  currency: string;
  totalEarnedCents: number;
  walletBalanceCents: number;
  pendingBalanceCents: number;
  availableCents: number;
  payoutSchedule: string;
  nextPayouts: {
    id: string;
    amountCents: number;
    currency: string;
    status: string;
    arrivalDate: string;
  }[];
  refunds: {
    id: string;
    paymentId: string;
    amountCents: number;
    netCents: number;
    reason: string;
    source: string;
    createdAt: string;
  }[];
  disputes: {
    id: string;
    chargeId: string;
    amountCents: number;
    currency: string;
    reason: string;
    status: string;
    openedAt: string;
    evidenceDueBy: string | null;
  }[];
  payoutFreeze: {
    id: string;
    disputeId: string;
    status: string;
    reason: string;
    error: string;
    frozenAt: string;
    releasedAt: string | null;
  } | null;
  connected: boolean;
  stripeConfigured: boolean;
  stripeDashboardUrl: string;
  stripeBalanceError: string;
}

export interface StudioNewsletterIssue {
  id: string;
  publisherId: string;
  subject: string;
  previewText: string | null;
  html?: string;
  /** Article annoncé. null = message libre (Pro) ou digest. */
  articleId?: string | null;
  /** Brouillon généré depuis plusieurs articles (ouvert à tous). */
  isDigest?: boolean;
  status: string;
  totalRecipients: number;
  sentCount: number;
  failedCount: number;
  createdAt: string;
  updatedAt: string;
  sentAt: string | null;
  scheduledAt?: string | null;
}

export interface StudioNewsletterArticle {
  id: string;
  title: string;
  excerpt: string;
  url: string;
}

export interface StudioNewsletterStats {
  clicks: number;
  uniqueRecipients: number;
  links: { url: string; clicks: number; uniqueRecipients: number }[];
  messages: {
    messageType: string;
    messageId: string;
    title: string;
    clicks: number;
    uniqueRecipients: number;
  }[];
}

export interface StudioSubscriber {
  id: string;
  email: string;
  isActive: boolean;
  isPremium: boolean;
  ltvCents: number;
  createdAt: string;
}

export interface StudioMediaAsset {
  id: string;
  sha256?: string;
  url: string;
  status: string;
  targetType: string;
  createdAt: string;
}

export interface StudioNavigationLink {
  id?: string;
  label: string;
  url: string | null;
  order?: number;
  isExternal?: boolean;
  parentId?: string | null;
}

export interface StudioSocialLink {
  platform: string;
  url: string;
  order?: number;
}

export interface StudioSettingsCategory {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  parentId?: string | null;
}

export interface StudioSearchCategory {
  id: string;
  name: string;
  slug: string;
  articleCount: number;
}

export interface StudioPublisherSettings {
  id: string;
  name: string;
  slug: string;
  subdomain?: string | null;
  customDomain?: string | null;
  heroText?: string | null;
  accentColor?: string | null;
  fontFamily?: string | null;
  themeMode?: string | null;
  layoutStyle?: string | null;
  logoUrl?: string | null;
  headerImageUrl?: string | null;
  footerText?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  allowIndexing?: boolean;
  supportUrl?: string | null;
  type: string;
  subscriberCount?: number;
  siteOptions?: Record<string, unknown> | null;
  navigation?: StudioNavigationLink[];
  socialLinks?: StudioSocialLink[];
  categories?: StudioSettingsCategory[];
}

export interface StudioEbookSummary {
  id: string;
  title: string;
  author: string;
  language: string;
  chapterCount: number;
  hasCover: boolean;
  progressChapter: number;
  progressPct: number;
  progressParagraph: number;
  createdAt: string;
}

export interface StudioEbookDetail extends StudioEbookSummary {
  chapters: { title: string; html: string }[];
}

export interface StudioMediaWorkspace {
  id: string;
  name: string;
  slug?: string;
  logoUrl?: string | null;
  type: 'PERSONAL' | 'MEDIA';
  role?: string;
  publisherId: string;
}

export interface StudioMediaPublisher {
  id: string;
  name: string;
  slug: string;
  subdomain?: string | null;
  customDomain?: string | null;
  bio?: string | null;
  logoUrl?: string | null;
  heroText?: string | null;
  headerImageUrl?: string | null;
  footerText?: string | null;
  accentColor?: string | null;
  themeMode?: string | null;
  layoutStyle?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  allowIndexing: boolean;
  supportUrl?: string | null;
  fontFamily?: string | null;
  _count?: { articles: number };
}

export interface StudioMediaMemberUser {
  id: string;
  name?: string | null;
  username?: string | null;
  logoUrl?: string | null;
}

export interface StudioMediaMember {
  id: string;
  role: string;
  permissions: string[];
  status: string;
  joinedAt: string;
  user: StudioMediaMemberUser;
}

export interface StudioMediaDetail {
  id: string;
  publisher: StudioMediaPublisher;
  members: StudioMediaMember[];
}

export interface StudioMediaDetailResponse {
  media: StudioMediaDetail;
  myRole: string;
  canManageApiKeys: boolean;
  canViewAudit: boolean;
}

export interface StudioMediaSettingsInput {
  name?: string;
  bio?: string | null;
  logoUrl?: string | null;
  subdomain?: string | null;
  customDomain?: string | null;
  accentColor?: string | null;
  heroText?: string | null;
  headerImageUrl?: string | null;
  footerText?: string | null;
  themeMode?: string | null;
  layoutStyle?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  allowIndexing?: boolean;
  fontFamily?: string | null;
  supportUrl?: string | null;
  siteOptions?: Record<string, unknown> | null;
}

export interface StudioMediaAuditActor {
  id: string;
  name?: string | null;
  username?: string | null;
  logoUrl?: string | null;
}

export interface StudioMediaAuditEntry {
  id: string;
  action: string;
  metadata: Record<string, unknown>;
  createdAt: string;
  actor?: StudioMediaAuditActor | null;
}

export interface StudioMediaAuditPage {
  entries: StudioMediaAuditEntry[];
  total: number;
  limit: number;
  offset: number;
}

export interface StudioPendingMediaInvite {
  mediaId: string;
  mediaName: string;
  role: string;
  invitedAt: string;
  inviterName?: string;
}

export interface StudioMediaInviteLink {
  id: string;
  mediaId: string;
  token: string;
  role: string;
  expiresAt?: string | null;
  maxUses: number;
  usedCount: number;
  isRevoked: boolean;
  createdAt: string;
}

export interface StudioMediaLinkPreview {
  mediaId: string;
  name: string;
  slug: string;
  logoUrl?: string | null;
  heroText?: string | null;
  role: string;
  inviter?: {
    id: string;
    name?: string | null;
    username?: string | null;
    logoUrl?: string | null;
  } | null;
  inviterName?: string | null;
  expiresAt?: string | null;
  maxUses: number;
  usedCount: number;
  isValid: boolean;
  statusText: string;
}

export interface StudioMediaJoinResult {
  success: boolean;
  mediaId?: string;
  role?: string;
}

export interface StudioMediaApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt?: string | null;
  createdByUserId?: string | null;
  createdByName?: string | null;
  createdByUsername?: string | null;
}

export interface StudioMediaApiKeyCreated extends StudioMediaApiKey {
  secret: string;
}

export interface StudioAppealMessage {
  id: string;
  authorId: string;
  body: string;
  createdAt: string;
}

export interface StudioAppeal {
  id: string;
  subjectType: string;
  subjectId: string;
  decisionId?: string | null;
  openedBy: string;
  status: string;
  outcome?: string | null;
  staffNote: string;
  decidedBy?: string | null;
  decidedAt?: string | null;
  createdAt: string;
  dueAt?: string;
  slaState?: string;
  messages?: StudioAppealMessage[];
}

// ─────────────────────────────────────────────────────────────────────
// Analytics créateur détaillés (GET /v1/analytics/*)
// ─────────────────────────────────────────────────────────────────────

export type AnalyticsPeriod = '24h' | '7d' | '30d' | '90d' | 'all';

export interface AnalyticsProvenanceBucket {
  key: string;
  count: number;
}

export interface AnalyticsProvenanceBreakdown {
  bySource: AnalyticsProvenanceBucket[];
  byHostname: AnalyticsProvenanceBucket[];
  byReferrer: AnalyticsProvenanceBucket[];
}

export interface AnalyticsDailySeriesPoint {
  day: string;
  count: number;
}

export interface ArticleReadingStats {
  articleId: string;
  totalViews: number;
  timeseries: AnalyticsDailySeriesPoint[];
  byHostname: AnalyticsProvenanceBucket[];
  bySource: AnalyticsProvenanceBucket[];
  likes: number;
  bookmarks: number;
  comments: number;
  highlights: number;
  highlightsPublic: number;
  highlightsPrivate: number;
  annotations: number;
  reposts: number;
  totalInteractions: number;
  completionRate: number;
}

export interface CreatorReadingStats {
  articleIds: string[];
  perArticle: Record<string, number>;
  totalViews: number;
  avgDwellSeconds: number;
  dailySeries: AnalyticsDailySeriesPoint[];
  provenance: AnalyticsProvenanceBreakdown;
}

export interface AnalyticsTopContentItem {
  id: string;
  title: string;
  type: string;
  publishedAt: string;
  viewsCount: number;
  likesCount: number;
  repostsCount: number;
}

export interface AnalyticsAudienceSummary {
  total: number;
  active: number;
  premium: number;
}

export interface AnalyticsFinancialMetrics {
  mrrCents: number;
  arrCents: number;
  grossVolumeCents: number;
  activeSubscribersCount: number;
  freeSubscribersCount: number;
  conversionRatePercent: number;
}

// ─────────────────────────────────────────────────────────────────────
// Billing lecteur & abonnements newsletters (/v1/me/billing, /v1/me/subscriptions)
// ─────────────────────────────────────────────────────────────────────

export interface ReaderWalletTransaction {
  id: string;
  type: string;
  amountCents: number;
  createdAt: string;
}

export interface ReaderBillingPublisher {
  name: string | null;
  logoUrl: string | null;
  slug: string;
}

export interface ReaderBillingSubscription {
  id: string;
  publisher: ReaderBillingPublisher | null;
}

export interface ReaderBillingData {
  walletBalanceCents: number;
  walletTransactions: ReaderWalletTransaction[];
  subscriptions: ReaderBillingSubscription[];
}

export interface ReaderSubscriptionPublisher {
  id: string;
  name: string;
  slug: string;
  subdomain: string | null;
  logoUrl: string | null;
  type: string;
}

export interface ReaderSubscription {
  id: string;
  publisherId: string;
  email: string;
  receiveArticles: boolean;
  isActive: boolean;
  isPremium: boolean;
  status: string;
  createdAt: string;
  publisher: ReaderSubscriptionPublisher;
}

export interface ReaderSubscriptionStatus {
  subscribed: boolean;
  receiveArticles: boolean;
  isActive: boolean;
  subscriptionId?: string | null;
}

export interface UpdateReaderSubscriptionInput {
  receiveArticles?: boolean;
  isActive?: boolean;
}

export interface UpdateReaderSubscriptionResult {
  success: boolean;
  receiveArticles: boolean;
  isActive: boolean;
}

// ─────────────────────────────────────────────────────────────────────
// Support (/v1/support/*)
// ─────────────────────────────────────────────────────────────────────

export interface SupportTicketMessage {
  id: string;
  authorId: string;
  body: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  kind: string;
  subject: string;
  openedBy: string;
  status: string;
  assignee: string | null;
  relatedType: string;
  relatedId: string;
  staffNote: string;
  closedBy: string | null;
  closedAt: string | null;
  createdAt: string;
  messages?: SupportTicketMessage[];
}

export interface OpenSupportTicketInput {
  kind: string;
  subject: string;
  message: string;
  relatedType?: string;
  relatedId?: string;
}

export interface SupportArticle {
  id: string;
  slug: string;
  titleFr: string;
  titleEn: string;
  bodyFr: string;
  bodyEn: string;
  position: number;
  published: boolean;
  createdAt: string;
  updatedAt: string;
}

// ─────────────────────────────────────────────────────────────────────
// Collaborations (/v1/collaborations/*)
// ─────────────────────────────────────────────────────────────────────

export interface CollaborationUser {
  id: string;
  name: string | null;
  username: string | null;
  logoUrl?: string | null;
  isCertified?: boolean;
}

export interface CollaborationArticle {
  id: string;
  title: string;
  slug: string;
}

export interface CollaborationRequest {
  id: string;
  articleId: string;
  status: string;
  requestedRole: string;
  requestedOrder: number;
  showOnPublicProfile: boolean;
  createdAt: string;
  article: CollaborationArticle;
  inviter?: CollaborationUser | null;
  invitee?: CollaborationUser | null;
}

export interface CollaborationListResponse {
  received: CollaborationRequest[];
  sent: CollaborationRequest[];
}

export interface CollaborationLinkPreview {
  articleId: string;
  title: string;
  slug: string;
  author: CollaborationUser;
  role: string;
  expiresAt?: string | null;
  maxUses: number;
  usedCount: number;
  isValid: boolean;
  statusText: string;
}

export interface JoinCollaborationResult {
  success: boolean;
  articleId: string;
  role: string;
}

export interface ArticleCollaborationLink {
  id: string;
  articleId: string;
  token: string;
  role: string;
  expiresAt?: string | null;
  maxUses: number;
  usedCount: number;
  isRevoked: boolean;
  createdAt: string;
}

export interface CreateCollaborationLinkInput {
  articleId: string;
  role?: string;
  expiresInHours?: number;
  maxUses?: number;
}

// ─────────────────────────────────────────────────────────────────────
// Historique & journal d'article (/v1/articles/{id}/snapshots|events)
// ─────────────────────────────────────────────────────────────────────

export interface ArticleSnapshotItem {
  id: string;
  articleId: string;
  actorId?: string | null;
  actorName?: string | null;
  actorUsername?: string | null;
  actorAvatar?: string | null;
  title: string;
  content: string;
  wordCount: number;
  reason: string;
  createdAt: string;
}

export interface ArticleEventItem {
  id: string;
  type: string;
  fromStatus?: string;
  toStatus?: string;
  scheduledAt?: string | null;
  actorId?: string;
  actorName?: string;
  actorUsername?: string;
  createdAt: string;
}

export interface ArticleReviewFeedback {
  id: string;
  articleId: string;
  action: string;
  comment?: string | null;
  createdAt: string;
  reviewerName?: string | null;
  reviewerUsername?: string | null;
  reviewerLogo?: string | null;
}

export interface TransferArticleInput {
  targetPublisherId: string;
  targetCategoryId?: string | null;
  showOnPersonalProfile?: boolean;
}

export interface ForkPersonalResult {
  id: string;
  alreadyExisted: boolean;
}

export interface SubmitRevisionResult {
  originArticleId: string;
  status: string;
}

// ─────────────────────────────────────────────────────────────────────
// Outils Studio Vague 5 : livres, traduction, clés API, webhooks, OAuth,
// import d'abonnés, notes d'ebooks, onboarding lecteur
// ─────────────────────────────────────────────────────────────────────

export interface CompileBookInput {
  title: string;
  author?: string;
  articleIds: string[];
}

export interface CompiledBookResult {
  data: ArrayBuffer;
  contentType: string;
  filename: string;
}

export interface TranslateTextInput {
  text: string;
  target: string;
}

export interface TranslateTextResult {
  text: string;
  target: string;
}

export interface PersonalApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
}

export interface StudioWebhookDelivery {
  id: string;
  status: string;
  httpStatus: number | null;
  event: string;
  createdAt: string;
  responseBody?: string | null;
  attempts?: number;
}

export interface StudioWebhook {
  id: string;
  name: string;
  url: string;
  events: string[];
  active: boolean;
  createdAt: string;
  updatedAt?: string;
  deliveries: StudioWebhookDelivery[];
  lastDelivery: StudioWebhookDelivery | null;
}

export interface CreateWebhookInput {
  publisherId: string;
  name: string;
  url: string;
  events: string[];
}

export interface WebhookTestResult {
  success: boolean;
  status: number;
  response: string;
}

export interface StudioOAuthClient {
  id: string;
  clientId: string;
  name: string;
  description: string;
  logoUrl: string;
  homepageUrl: string;
  redirectUris: string[];
  scopes: string[];
  clientType: 'CONFIDENTIAL' | 'PUBLIC' | string;
  status: string;
  publisherId?: string;
  hasSecret: boolean;
  createdAt: string;
}

export interface CreateOAuthClientInput {
  name: string;
  description?: string;
  logoUrl?: string;
  homepageUrl?: string;
  redirectUris: string[];
  scopes?: string[];
  clientType?: 'CONFIDENTIAL' | 'PUBLIC';
  publisherId?: string;
}

export interface CreateOAuthClientResult {
  clientId: string;
  clientSecret?: string;
}

export interface SubscriberImportDeclarations {
  noPurchased: boolean;
  noScraped: boolean;
  noUnsubscribed: boolean;
  suppressionListIdentified: boolean;
  consentPurpose: string;
}

export interface SubscriberImportInput {
  source: string;
  sourceDetail?: string;
  collectionPeriod?: string;
  optInMethod?: string;
  lastSendAt?: string | null;
  declarations: SubscriberImportDeclarations;
  proofRefs?: string[];
  content: string;
}

export interface SubscriberImportStats {
  received: number;
  valid: number;
  invalid: number;
  duplicates: number;
  suppressed: number;
  alreadySubscribed: number;
  pendingConfirmation: number;
  excluded: number;
  truncated: boolean;
}

export interface SubscriberImportBatch {
  id: string;
  publisherId: string;
  status: string;
  source: string;
  sourceDetail?: string;
  fileVersion: number;
  fileFingerprint?: string;
  rowCount: number;
  stats: SubscriberImportStats;
  decision?: string;
  publicReason?: string;
  submittedAt?: string;
  reviewDueAt?: string;
  suspendedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriberImportRow {
  email: string;
  status: string;
  reason?: string;
}

export interface SubscriberImportDecision {
  id: string;
  decision: string;
  actorKind: string;
  internalReason?: string;
  publicReason?: string;
  limits?: Record<string, unknown>;
  fileVersion: number;
  expiresAt?: string;
  createdAt: string;
}

export interface SubscriberImportEvent {
  type: string;
  actorKind: string;
  detail?: Record<string, unknown>;
  createdAt: string;
}

export interface SubscriberImportSignals {
  previousBatches: number;
  previousRejected: number;
  previousSuspended: number;
  sameFileFingerprint: boolean;
  crossBatchDuplicates: number;
  publisherName: string;
  publisherType: string;
  requesterUsername: string;
  requesterEmail: string;
  requesterPhoneVerified: boolean;
}

export interface SubscriberImportReconfirmWave {
  id: string;
  batchId: string;
  status: string;
  waveSize: number;
  sentCount: number;
  confirmedCount: number;
  expiredCount: number;
  skippedCount: number;
  expiresAt?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriberImportSendWave {
  id: string;
  batchId: string;
  status: string;
  budgetCap: number;
  budgetConsumed: number;
  sentCount: number;
  skippedCount: number;
  failedCount: number;
  hardBounceCount: number;
  complaintCount: number;
  unsubscribeCount: number;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriberImportReview {
  batch: SubscriberImportBatch;
  declarations: Record<string, unknown>;
  proofRefs: string[];
  sourceDetail?: string;
  optInMethod?: string;
  stats: SubscriberImportStats;
  rows: SubscriberImportRow[];
  rowCounts: Record<string, number>;
  decisions: SubscriberImportDecision[];
  events: SubscriberImportEvent[];
  signals: SubscriberImportSignals;
  reconfirmWaves: SubscriberImportReconfirmWave[];
  sendWaves: SubscriberImportSendWave[];
}

export interface StudioEbookNote {
  id: string;
  chapterIndex: number;
  chapterTitle: string;
  excerpt: string;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface StudioEbookNoteRef extends StudioEbookNote {
  ebookId: string;
  ebookTitle: string;
  ebookAuthor: string;
}

export interface AddEbookNoteInput {
  chapter: number;
  chapterTitle: string;
  excerpt: string;
  note: string;
}

export interface OnboardingSubtopic {
  id: string;
  name: string;
  slug: string;
  tags?: string[];
}

export interface OnboardingCategory {
  id: string;
  name: string;
  slug: string;
  icon: string;
  subtopics: OnboardingSubtopic[];
}

export interface OnboardingCreator {
  id: string;
  name: string | null;
  slug: string | null;
  subdomain: string | null;
  logoUrl: string | null;
  heroText: string | null;
  isCertified: boolean;
}

export interface OnboardingData {
  categories: OnboardingCategory[];
  suggestedCreators: OnboardingCreator[];
}

export interface OnboardingCompleteInput {
  interests?: string[];
  subtopics?: string[];
  onboardingText?: string;
  mutedWords?: string[];
  creatorsToFollow?: string[];
  gender?: string;
  ageRange?: string;
  pronouns?: string;
  readingLanguages?: string[];
}
