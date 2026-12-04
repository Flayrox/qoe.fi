// =====================================================================
// 🧠 Types du feed — version locale (core, Go-only)
// =====================================================================
// Structures du fil de pensées / articles telles que renvoyées par l'API Go
// (GET /v1/feed/hydrate, /v1/home/feed) — parité avec les shapes Prisma
// historiques. Porté depuis packages/db (types.ts + repositories/posts.ts).
// =====================================================================

export interface FeedAuthor {
  id: string;
  name: string | null;
  username: string | null;
  logoUrl: string | null;
  isCertified: boolean;
  /** Nature publique du compte (PERSONAL | MEDIA) — décide de l'avatar. */
  type?: 'PERSONAL' | 'MEDIA' | string | null;
}

export interface FeedPublisher {
  id: string;
  /** Le Go peut renvoyer une nature publique supplémentaire : ne pas la figer. */
  type: 'PERSONAL' | 'MEDIA' | (string & {});
  name: string;
  slug: string;
  subdomain: string | null;
  customDomain: string | null;
  logoUrl: string | null;
  heroText: string | null;
  isCertified: boolean;
}

// Shape réelle de GET /v1/feed/* : `posts.Poll` (déjà formaté par Go). Les
// champs `_count`/`votes` ne sont plus envoyés — `formatPollData` les tolère
// encore pour les anciens snapshots, mais les compteurs viennent du serveur.
export interface FeedPoll {
  id: string;
  thoughtId: string;
  expiresAt: Date | string;
  isExpired?: boolean;
  totalVotes?: number;
  userVotedOptionId?: string | null;
  options?: Array<{
    id: string;
    text: string;
    order: number;
    voteCount?: number;
    percentage?: number;
    _count?: { votes: number };
  }>;
  votes?: Array<{ optionId: string; userId: string }>;
}

export interface FormattedPoll {
  id: string;
  thoughtId: string;
  expiresAt: Date | string;
  isExpired: boolean;
  totalVotes: number;
  userVotedOptionId: string | null;
  options: Array<{
    id: string;
    text: string;
    order: number;
    voteCount: number;
    percentage: number;
  }>;
}

import { formatPollData } from '@qoe/social';

export { formatPollData };

// FeedPost est une pensée du fil (poll déjà formaté). Les dates arrivent en
// string RFC3339 depuis le JSON Go (ou en Date côté Prisma fallback).
export interface FeedPost {
  id: string;
  content: string;
  imageUrl: string | null;
  createdAt: Date | string;
  tags?: string[];
  author: FeedAuthor;
  isPinned?: boolean;
  why?: string;
  repostId?: string | null;
  parentUnavailable?: boolean;
  parentUnavailableReason?: 'blocked' | 'deleted' | 'unavailable' | string | null;
  parent?: {
    id: string;
    content: string | null;
    createdAt: Date | string;
    author: FeedAuthor;
  } | null;
  repost?: FeedPost | null;
  quotedExcerpt?: string | null;
  /** Article commenté, résolu par Go (contexte d'un commentaire dans un flux). */
  rootArticleId?: string | null;
  rootArticle?: {
    id: string;
    title: string;
    slug: string;
    isPremium: boolean;
    publisher: FeedPublisher;
    author: FeedAuthor;
  } | null;
  quotedAnnotation?: {
    id: string;
    note: string;
    excerpt: string;
    quoteOrdinal?: number;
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
  } | null;
  quotedArticle?: {
    id: string;
    title: string;
    slug: string;
    content?: string | null;
    isPremium: boolean;
    // Contexte du passage résolu par le serveur (texte canonique) — fini le
    // strip HTML + indexOf côté client.
    quoteContext?: {
      before: string;
      highlight: string;
      after: string;
      start: number;
      end: number;
      sha: string;
    } | null;
    publisher: FeedPublisher;
    author: FeedAuthor;
  } | null;
  likes?: { userId: string }[];
  reposts?: { id: string; authorId?: string; content?: string | null }[];
  _count?: { likes: number; replies: number; reposts: number };
  poll: FormattedPoll | null;
}

export interface FeedSlice {
  id: string;
  rootPost?: FeedPost | null;
  parentPost?: FeedPost | null;
  targetPost: FeedPost;
  isIncompleteThread: boolean;
  hiddenIntermediateCount?: number;
  /** Réponse dont le parent est bloqué/supprimé : placeholder, jamais le contenu. */
  parentUnavailable?: boolean;
  parentUnavailableReason?: 'blocked' | 'deleted' | 'unavailable' | string;
}

// Forme des posts après normalisation pour les cartes (dates ISO, citations
// renommées `articleQuote`). Distincte du payload brut FeedPost ci-dessus.
export interface FeedQuotedArticle {
  id: string;
  title: string;
  slug: string;
  content?: string | null;
  isPremium: boolean;
  quoteContext?: {
    before: string;
    highlight: string;
    after: string;
    start: number;
    end: number;
    sha: string;
  } | null;
  publisher: {
    name: string;
    subdomain: string | null;
    customDomain: string | null;
  } | null;
  author: FeedAuthor;
}

export interface FeedAnnotationQuote {
  id: string;
  note: string;
  excerpt: string;
  quoteOrdinal?: number;
  canonicalStart?: number;
  canonicalEnd?: number;
  contentSha?: string;
  reader: {
    id: string;
    name: string | null;
    username: string | null;
    logoUrl: string | null;
    type?: string;
  };
}

export interface FeedQuotedThought {
  id: string;
  content: string;
  imageUrl?: string | null;
  createdAt?: string | Date;
  author: FeedAuthor;
  repost?: FeedQuotedThought | null;
  articleQuote?: FeedQuotedArticle | null;
  annotationQuote?: FeedAnnotationQuote | null;
  quotedExcerpt?: string | null;
}

export interface FeedItemPost {
  id: string;
  title?: string;
  slug?: string;
  content: string;
  imageUrl: string | null;
  createdAt: Date | string;
  tags?: string[];
  author: FeedAuthor;
  isPinned?: boolean;
  why?: string;
  parentUnavailable?: boolean;
  parentUnavailableReason?: 'blocked' | 'deleted' | 'unavailable' | string | null;
  parent?: {
    id: string;
    content: string;
    createdAt: Date | string;
    author: FeedAuthor;
  } | null;
  repost?: FeedQuotedThought | null;
  quotedExcerpt?: string | null;
  rootArticleId?: string | null;
  rootArticle?: FeedQuotedArticle | null;
  articleQuote?: FeedQuotedArticle | null;
  annotationQuote?: FeedAnnotationQuote | null;
  category?: { name: string } | null;
  published?: boolean;
  isPremium?: boolean;
  readingTime?: number;
  likesCount?: number;
  repliesCount?: number;
  repostsCount?: number;
  liked?: boolean;
  reposted?: boolean;
  _count?: { likes: number; replies: number; reposts: number };
  poll: FormattedPoll | null;
}

// Contrat de lecture consommé par la UI : le serveur a déjà choisi le post
// effectif, le contexte et la raison. Aucun composant ne les redérive.
export interface FeedItemReason {
  type: 'repost' | 'pin' | 'article_repost';
  by: FeedAuthor;
  at: string;
}

export interface FeedReplyContext {
  root: FeedItemPost | null;
  article?: FeedQuotedArticle | null;
  parent: FeedItemPost | null;
  grandparentAuthor?: FeedAuthor | null;
}

export interface FeedItem {
  /** Identité de transport de la slice (clé de liste/impression). */
  id?: string;
  post: FeedItemPost;
  reply?: FeedReplyContext;
  reason?: FeedItemReason;
  why?: string;
  /** Métadonnées de pagination de la slice, conservées pour l'affichage. */
  isIncompleteThread?: boolean;
  hiddenIntermediateCount?: number;
}

export interface FeedAttribution {
  user: FeedAuthor;
  role: string;
  order: number;
  isVisible: boolean;
  consentStatus: string;
}

// Article du feed tel que renvoyé par le JSON Go (hydrate / home/feed).
export interface FeedArticle {
  id: string;
  title: string;
  slug: string;
  content: string;
  imageUrl: string | null;
  published: boolean;
  isPremium: boolean;
  visibility: string;
  readingTime: number;
  status: string;
  completionRate: number;
  semanticTags: string[];
  allowPublicAnnotations: boolean;
  allowComments: boolean;
  scheduledAt: string | null;
  publisherId: string;
  authorId: string;
  categoryId: string | null;
  tierId: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  createdAt: string | Date;
  updatedAt: string | Date;
  author: FeedAuthor;
  publisher: FeedPublisher;
  coAuthors: FeedAuthor[];
  attributions: FeedAttribution[];
  category: {
    name: string;
    slug?: string;
    parent?: { name: string; slug?: string } | null;
  } | null;
  likes?: { userId: string }[];
  _count?: { likes: number; replies: number; reposts: number };
}

// 📚 DTO Article de Feed (composants — parité packages/db FeedArticleDTO).
export interface FeedJournalist {
  id: string;
  name: string | null;
  username: string | null;
  logoUrl: string | null;
  isCertified: boolean;
  type?: 'PERSONAL' | 'MEDIA' | string | null;
  role?: string;
  order?: number;
  isVisible?: boolean;
  consentStatus?: string;
}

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
  author: {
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
    journalist?: FeedJournalist | null;
    coAuthors?: FeedJournalist[];
    contributors?: FeedJournalist[];
  };
  category: {
    name: string;
    slug?: string;
    parent?: { name: string; slug?: string } | null;
  } | null;
  tags?: string[];
  contributors?: FeedJournalist[];
  likesCount?: number;
  repliesCount?: number;
  liked?: boolean;
}
