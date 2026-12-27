// =====================================================================
// 🔌 Universal HTTP Client — @qoe/sdk
// =====================================================================
// 📖 Compatible avec le Web, Node.js et React Native / Mobile (Expo).
// ⚠️ Utilisé principalement par le mobile (apps/mobile) pour appeler
//    directement l'API Go (apps/api). L'enveloppe `{data: …}` du Go est
//    dépliée automatiquement : on lit toujours `res.data.<champ>`.
//    Les shapes exactes vivent dans packages/sdk/src/types.ts ; le contrat HTTP
//    partiel est dans docs/openapi/app-api.yaml.
// =====================================================================

import type {
  AddEbookNoteInput,
  AnalyticsAudienceSummary,
  AnalyticsFinancialMetrics,
  AnalyticsPeriod,
  AnalyticsProvenanceBreakdown,
  AnalyticsTopContentItem,
  AnnotationComment,
  ArticleCollaborationLink,
  ArticleEventItem,
  ArticleReadingStats,
  ArticleReviewFeedback,
  ArticleSnapshotItem,
  CollaborationLinkPreview,
  CollaborationListResponse,
  CollaborationRequest,
  CompileBookInput,
  CompiledBookResult,
  Conversation,
  CreateCollaborationLinkInput,
  CreateOAuthClientInput,
  CreateOAuthClientResult,
  CreateWebhookInput,
  CreatorReadingStats,
  DirectMessage,
  ForkPersonalResult,
  JoinCollaborationResult,
  MessagePage,
  OnboardingCompleteInput,
  OnboardingData,
  OpenSupportTicketInput,
  PersonalApiKey,
  ReaderBillingData,
  ReaderSubscription,
  ReaderSubscriptionStatus,
  AccountSessionData,
  ArticleCommentItem,
  ArticleData,
  ArticleFeedResult,
  CommentsPage,
  ConsentPreferencesData,
  FollowRequestsPage,
  CanonicalDocument,
  BookmarkItem,
  DeletionRequestData,
  EngagementPage,
  FeedPoll,
  FeedResult,
  FollowPage,
  Highlight,
  LegalDocumentFull,
  LegalDocumentSummary,
  MyHighlight,
  MyProfileData,
  MyProfileUpdateInput,
  NotificationPreferenceFlags,
  NotificationPrefsPatch,
  NotificationResult,
  PublicProfileData,
  PublisherProfileUpdateInput,
  QuotesPage,
  ReaderProfileData,
  ReadingHistoryResult,
  ReadingSessionInput,
  StudioAgendaItem,
  StudioAgendaPayload,
  StudioAppeal,
  StudioArticle,
  StudioArticleCapabilities,
  StudioArticleInput,
  StudioBillingTier,
  StudioCategory,
  StudioConnectStatus,
  StudioCreatorEarnings,
  StudioDashboardData,
  StudioEbookDetail,
  StudioEbookNote,
  StudioEbookNoteRef,
  StudioEbookSummary,
  StudioMediaAsset,
  StudioMediaApiKey,
  StudioMediaApiKeyCreated,
  StudioMediaAuditPage,
  StudioMediaDetailResponse,
  StudioMediaInviteLink,
  StudioMediaJoinResult,
  StudioMediaLinkPreview,
  StudioMediaSettingsInput,
  StudioOAuthClient,
  StudioPendingMediaInvite,
  StudioMediaWorkspace,
  StudioNewsletterArticle,
  StudioNewsletterIssue,
  StudioNewsletterStats,
  StudioPublisherSettings,
  StudioSearchCategory,
  StudioSubscriber,
  StudioWebhook,
  StudioWebhookDelivery,
  SubmitRevisionResult,
  SubscriberImportBatch,
  SubscriberImportInput,
  SubscriberImportReview,
  SupportArticle,
  SupportTicket,
  SimilarArticlesResult,
  SocialControlUser,
  Thought,
  ThreadData,
  TransferArticleInput,
  TranslateTextInput,
  TranslateTextResult,
  UpdateReaderSubscriptionInput,
  UpdateReaderSubscriptionResult,
  UserSettingsData,
  UserSettingsPatch,
  WebhookTestResult,
} from './types';
import type { SearchThoughtHit, SearchUserHit } from './actions/search';
import type { DiscoverShelf } from './actions/discover';

export interface QoeApiClientConfig {
  baseUrl?: string;
  getAuthToken?: () => string | Promise<string | null> | null;
  /** Délai d'une requête (ms). Défaut : `DEFAULT_REQUEST_TIMEOUT_MS`. */
  timeoutMs?: number;
}

/** Délai par défaut d'un appel API (ms) : un écran mobile ne doit pas pendre. */
export const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;

/**
 * Résout l'origine de l'API, dans l'ordre : config explicite, env publique
 * (web : NEXT_PUBLIC_API_URL, mobile : EXPO_PUBLIC_API_URL), origine du
 * navigateur, puis boucle locale Go.
 *
 * Aucun domaine propriétaire en dur : le même paquet sert qoe.fi, un
 * auto-hébergement et un futur CDN/edge.
 */
export function resolveApiBaseUrl(configured?: string): string {
  const fromEnv =
    process.env.NEXT_PUBLIC_API_URL?.trim() || process.env.EXPO_PUBLIC_API_URL?.trim() || '';
  const candidate = configured?.trim() || fromEnv;
  if (candidate) return candidate.replace(/\/+$/, '');
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }
  // Port par défaut du backend Go (apps/api/internal/config) : 8090.
  return 'http://localhost:8090';
}

export type ApiResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: string;
      status?: number;
      code?: string;
      retryAfterSeconds?: number;
      requestId?: string;
    };

function formatRetryCountdown(retryAfterSeconds?: number): string {
  if (
    typeof retryAfterSeconds === 'number' &&
    Number.isFinite(retryAfterSeconds) &&
    retryAfterSeconds > 0
  ) {
    const sec = Math.ceil(retryAfterSeconds);
    return ` Réessayez dans ${sec} seconde${sec > 1 ? 's' : ''}.`;
  }
  return '';
}

/**
 * Traduit les codes d'erreur de sécurité / anti-abus en messages français clairs.
 */
export function formatSecurityErrorMessage(err: {
  status?: number;
  code?: string;
  retryAfterSeconds?: number;
  error?: string;
}): string {
  const countdown = formatRetryCountdown(err.retryAfterSeconds);

  switch (err.code) {
    case 'WRITE_COOLDOWN':
      return `Vous publiez un peu trop vite.${countdown || ' Veuillez patienter un instant avant de réessayer.'}`;
    case 'SPAM_DUPLICATE':
      return `Ce contenu ressemble à un envoi récent identique.${countdown || ' Veuillez modifier votre message ou patienter.'}`;
    case 'SPAM_UNICODE':
      return 'Votre message contient des caractères non autorisés ou suspects.';
    case 'UNSAFE_URL':
      return 'Un lien présent dans votre message a été bloqué par sécurité.';
    case 'UNSAFE_HTML':
      return 'Le contenu HTML fourni contient des éléments non autorisés.';
    case 'PAYLOAD_TOO_LARGE':
      return 'Le contenu envoyé dépasse la taille maximale autorisée.';
    case 'CHALLENGE_REQUIRED':
      return 'Une vérification de sécurité supplémentaire est requise avant de continuer.';
  }

  if (err.status === 429) {
    return `Trop de requêtes effectuées.${countdown || ' Veuillez patienter un instant.'}`;
  }
  if (err.status === 413) {
    return 'Le contenu envoyé dépasse la taille maximale autorisée.';
  }

  return err.error || 'Une erreur est survenue. Veuillez réessayer.';
}

function parseRetryAfterSeconds(headers?: Headers): number | undefined {
  const raw = headers?.get?.('Retry-After') ?? headers?.get?.('retry-after');
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return undefined;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function parseRequestId(headers?: Headers): string | undefined {
  const raw = headers?.get?.('X-Request-Id') ?? headers?.get?.('x-request-id');
  const trimmed = raw?.trim();
  return trimmed ? trimmed : undefined;
}

export class QoeApiClient {
  private baseUrl: string;
  private getAuthToken?: () => string | Promise<string | null> | null;
  private timeoutMs: number;

  constructor(config?: QoeApiClientConfig) {
    this.baseUrl = resolveApiBaseUrl(config?.baseUrl);
    this.getAuthToken = config?.getAuthToken;
    this.timeoutMs =
      typeof config?.timeoutMs === 'number' && config.timeoutMs > 0
        ? config.timeoutMs
        : DEFAULT_REQUEST_TIMEOUT_MS;
  }

  private async request<T>(path: string, options: RequestInit = {}): Promise<ApiResult<T>> {
    // Réessaie uniquement les lectures (GET/HEAD), idempotentes : une erreur
    // réseau transitoire, un 429 (rate-limit) ou un 5xx ne doit pas casser
    // tout un écran — on retente avec un backoff exponentiel.
    const method = (options.method ?? 'GET').toUpperCase();
    const retryable = method === 'GET' || method === 'HEAD';
    const maxAttempts = retryable ? 3 : 1;

    let lastError = '';
    let lastStatus: number | undefined;
    let lastCode: string | undefined;
    let lastRetryAfterSeconds: number | undefined;
    let lastRequestId: string | undefined;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (attempt > 0) {
        await new Promise((resolve) => setTimeout(resolve, 400 * 2 ** (attempt - 1)));
      }

      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          ...(options.headers as Record<string, string>),
        };

        if (this.getAuthToken) {
          const token = await this.getAuthToken();
          if (token) {
            headers['Authorization'] = `Bearer ${token}`;
          }
        }

        const url = `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
        const response = await fetch(url, {
          ...options,
          headers,
          // Un signal explicite (annulation d'écran) prime sur le délai.
          signal: options.signal ?? AbortSignal.timeout(this.timeoutMs),
        });

        const json = await response.json().catch(() => ({}));

        if (!response.ok) {
          lastStatus = response.status;
          lastError =
            json.error || json.message || `HTTP ${response.status}: ${response.statusText}`;
          lastCode = typeof json.code === 'string' && json.code.length > 0 ? json.code : undefined;
          lastRetryAfterSeconds = parseRetryAfterSeconds(response.headers);
          lastRequestId = parseRequestId(response.headers);

          if (retryable && (response.status === 429 || response.status >= 500)) {
            continue;
          }
          return {
            ok: false,
            error: lastError,
            status: response.status,
            ...(lastCode ? { code: lastCode } : {}),
            ...(lastRetryAfterSeconds !== undefined
              ? { retryAfterSeconds: lastRetryAfterSeconds }
              : {}),
            ...(lastRequestId ? { requestId: lastRequestId } : {}),
          };
        }

        return {
          ok: true,
          data: json.data !== undefined ? json.data : json,
        };
      } catch (err: unknown) {
        lastError = err instanceof Error ? err.message : 'Network Error';
        if (retryable) {
          continue;
        }
        return {
          ok: false,
          error: lastError,
        };
      }
    }

    return {
      ok: false,
      error: lastError || 'Network Error',
      ...(lastStatus !== undefined ? { status: lastStatus } : {}),
      ...(lastCode ? { code: lastCode } : {}),
      ...(lastRetryAfterSeconds !== undefined ? { retryAfterSeconds: lastRetryAfterSeconds } : {}),
      ...(lastRequestId ? { requestId: lastRequestId } : {}),
    };
  }

  // ─── Feed & Content ──────────────────────────────────────────
  /**
   * GET /v1/feed — feed des publications suivies (pagination par offset).
   * ⚠️ Renvoie des `FeedSlice` (targetPost imbriqué), PAS des ThoughtData.
   *    Le param `tab` est ignoré par l'API Go.
   */
  public async getFeed(params?: {
    cursor?: string;
    limit?: number;
    tab?: 'for_you' | 'following' | 'discover';
  }) {
    const query = new URLSearchParams();
    if (params?.cursor) query.set('cursor', params.cursor);
    if (params?.limit) query.set('limit', params.limit.toString());
    if (params?.tab) query.set('tab', params.tab);

    const queryString = query.toString() ? `?${query.toString()}` : '';
    return this.request<FeedResult>(`/v1/feed${queryString}`);
  }

  /**
   * GET /v1/feed/trending — pensées les plus engagées des 7 derniers jours.
   */
  public async getTrendingFeed(params?: { cursor?: string; limit?: number }) {
    const query = new URLSearchParams();
    if (params?.cursor) query.set('cursor', params.cursor);
    if (params?.limit) query.set('limit', params.limit.toString());
    const queryString = query.toString() ? `?${query.toString()}` : '';
    return this.request<FeedResult>(`/v1/feed/trending${queryString}`);
  }

  /**
   * GET /v1/feed/articles — articles publiés récents (feed mobile, écran
   * principal). Paginé par offset. Passer `following: true` pour ne recevoir
   * que les articles des publications et auteurs suivis par le viewer connecté.
   * ⚠️ Renvoie des `FeedArticle` (miroir ArticleCard web), PAS des FeedSlice.
   */
  public async getFeedArticles(params?: { cursor?: string; limit?: number; following?: boolean }) {
    const query = new URLSearchParams();
    if (params?.cursor) query.set('cursor', params.cursor);
    if (params?.limit) query.set('limit', params.limit.toString());
    if (params?.following) query.set('following', '1');
    const queryString = query.toString() ? `?${query.toString()}` : '';
    return this.request<ArticleFeedResult>(`/v1/feed/articles${queryString}`);
  }

  /**
   * GET /v1/posts/{id}/thread — fil complet (pensée + réponses).
   * Réponse : `{ post: ThreadData }`.
   */
  public async getThread(postId: string) {
    return this.request<{ post: ThreadData }>(`/v1/posts/${encodeURIComponent(postId)}/thread`);
  }

  /**
   * GET /v1/posts/{id} — lecture d'une pensée (shape `Thought`).
   */
  public async getThought(postId: string) {
    return this.request<Thought>(`/v1/posts/${encodeURIComponent(postId)}`);
  }

  /**
   * POST /v1/posts — créer une pensée (ou une réponse si parentId fourni).
   * Body : { content, tags?, imageUrl?, parentId?, repostId?, replyRestriction? }.
   * ⚠️ `repostId` = CITATION : le post référence une pensée existante avec un
   *    commentaire (contrairement au repost pur qui est vide).
   */
  public async createThought(
    content: string,
    options?: {
      imageUrl?: string;
      triggerWarning?: string;
      visibility?: 'public' | 'followers';
      parentId?: string;
      repostId?: string;
      tags?: string[];
      replyRestriction?: string;
      quotedArticleId?: string;
      quotedExcerpt?: string;
      poll?: { options: string[]; durationHours?: number };
      isDraft?: boolean;
      scheduledAt?: string;
    }
  ) {
    return this.request<Thought>('/v1/posts', {
      method: 'POST',
      body: JSON.stringify({
        content,
        ...(options?.poll ? { poll: options.poll } : {}),
        ...(options?.parentId ? { parentId: options.parentId } : {}),
        ...(options?.repostId ? { repostId: options.repostId } : {}),
        ...(options?.tags ? { tags: options.tags } : {}),
        ...(options?.imageUrl ? { imageUrl: options.imageUrl } : {}),
        ...(options?.triggerWarning ? { triggerWarning: options.triggerWarning } : {}),
        ...(options?.replyRestriction ? { replyRestriction: options.replyRestriction } : {}),
        ...(options?.quotedArticleId ? { quotedArticleId: options.quotedArticleId } : {}),
        ...(options?.quotedExcerpt ? { quotedExcerpt: options.quotedExcerpt } : {}),
        ...(options?.isDraft !== undefined ? { isDraft: options.isDraft } : {}),
        ...(options?.scheduledAt ? { scheduledAt: options.scheduledAt } : {}),
      }),
    });
  }

  /**
   * POST /v1/posts/{id}/reply — répondre à une pensée (threadgate vérifié côté serveur).
   */
  public async replyToThought(postId: string, content: string) {
    return this.request<Thought>(`/v1/posts/${encodeURIComponent(postId)}/reply`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    });
  }

  /**
   * GET /v1/posts/{id}/likes — liste paginée des utilisateurs qui ont liké.
   */
  public async getPostLikes(postId: string, params?: { cursor?: number; limit?: number }) {
    const query = new URLSearchParams();
    if (params?.cursor !== undefined) query.set('cursor', params.cursor.toString());
    if (params?.limit) query.set('limit', params.limit.toString());
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<EngagementPage>(`/v1/posts/${encodeURIComponent(postId)}/likes${qs}`);
  }

  /**
   * GET /v1/posts/{id}/reposts — liste paginée des utilisateurs qui ont
   * reposté (reposts purs).
   */
  public async getPostReposts(postId: string, params?: { cursor?: number; limit?: number }) {
    const query = new URLSearchParams();
    if (params?.cursor !== undefined) query.set('cursor', params.cursor.toString());
    if (params?.limit) query.set('limit', params.limit.toString());
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<EngagementPage>(`/v1/posts/${encodeURIComponent(postId)}/reposts${qs}`);
  }

  /**
   * GET /v1/posts/{id}/quotes — citations d'un post (posts avec repostId +
   * texte), paginées, en shape FeedPost complète.
   */
  public async getPostQuotes(postId: string, params?: { cursor?: number; limit?: number }) {
    const query = new URLSearchParams();
    if (params?.cursor !== undefined) query.set('cursor', params.cursor.toString());
    if (params?.limit) query.set('limit', params.limit.toString());
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<QuotesPage>(`/v1/posts/${encodeURIComponent(postId)}/quotes${qs}`);
  }

  /**
   * POST /v1/users/{id}/block — bloque/débloque un utilisateur.
   */
  public async toggleBlockUser(userId: string) {
    return this.request<{ blocked: boolean }>(`/v1/users/${encodeURIComponent(userId)}/block`, {
      method: 'POST',
    });
  }

  /**
   * POST /v1/users/{id}/mute — masque/démasque un utilisateur.
   */
  public async toggleMuteUser(userId: string) {
    return this.request<{ muted: boolean }>(`/v1/users/${encodeURIComponent(userId)}/mute`, {
      method: 'POST',
    });
  }

  /**
   * POST /v1/reports — signale un contenu (thought | article | user | comment).
   */
  public async createReport(data: {
    targetId: string;
    targetType: 'thought' | 'article' | 'user' | 'comment';
    reason: string;
    details?: string;
  }) {
    return this.request<{ success: boolean }>('/v1/reports', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  /**
   * POST /v1/posts/{id}/like — toggle like. ⚠️ Réponse `{liked}` uniquement
   * (pas de compteur) : dériver le compteur localement.
   */
  public async toggleLike(postId: string) {
    return this.request<{ liked: boolean }>(`/v1/posts/${encodeURIComponent(postId)}/like`, {
      method: 'POST',
    });
  }

  /**
   * POST /v1/posts/{id}/repost — toggle repost. ⚠️ Réponse `{reposted}` uniquement.
   */
  public async toggleRepost(postId: string) {
    return this.request<{ reposted: boolean }>(`/v1/posts/${encodeURIComponent(postId)}/repost`, {
      method: 'POST',
    });
  }

  /**
   * POST /v1/feed/show-less — « Voir moins de contenu comme ça » : exclusion
   * SQL (ContentFeedback) + éloignement vectoriel (EMA négatif) côté Go.
   */
  public async showLess(target: { thoughtId?: string; articleId?: string }) {
    return this.request<{
      success: boolean;
      hidden: boolean;
      vectorAdjusted: boolean;
      feedbackId: string;
    }>('/v1/feed/show-less', {
      method: 'POST',
      body: JSON.stringify(target),
    });
  }

  /**
   * POST /v1/feed/show-more — « Voir plus de contenu comme ça » : rapprochement
   * vectoriel positif (EMA) + ContentFeedback SHOW_MORE côté Go.
   */
  public async showMore(target: { thoughtId?: string; articleId?: string }) {
    return this.request<{
      success: boolean;
      featured: boolean;
      vectorAdjusted: boolean;
      feedbackId: string;
    }>('/v1/feed/show-more', {
      method: 'POST',
      body: JSON.stringify(target),
    });
  }

  /**
   * POST /v1/posts/{id}/poll/vote — vote sur un sondage (idempotent,
   * changer d'option remplace le vote). Renvoie le sondage reformaté.
   */
  public async votePoll(postId: string, optionId: string) {
    return this.request<FeedPoll>(`/v1/posts/${encodeURIComponent(postId)}/poll/vote`, {
      method: 'POST',
      body: JSON.stringify({ optionId }),
    });
  }

  /**
   * POST /v1/posts/{id}/poll/unvote — retire le vote.
   */
  public async unvotePoll(postId: string) {
    return this.request<FeedPoll>(`/v1/posts/${encodeURIComponent(postId)}/poll/unvote`, {
      method: 'POST',
    });
  }

  /**
   * POST /v1/posts/{id}/bookmark — toggle bookmark. ⚠️ Le bookmark Go cible
   * un Article (articleId), pas une pensée.
   */
  public async toggleBookmark(targetId: string, targetType: 'thought' | 'article' = 'thought') {
    return this.request<{ bookmarked: boolean }>(
      `/v1/posts/${encodeURIComponent(targetId)}/bookmark`,
      {
        method: 'POST',
        body: JSON.stringify({ targetType }),
      }
    );
  }

  /**
   * DELETE /v1/posts/{id} — suppression (soft) par l'auteur.
   */
  public async deleteThought(postId: string) {
    return this.request<{ deleted: boolean }>(`/v1/posts/${encodeURIComponent(postId)}`, {
      method: 'DELETE',
    });
  }

  /**
   * POST /v1/posts/{id}/pin — épingle/désépingle sur le profil.
   */
  public async togglePin(postId: string) {
    return this.request<{ pinned: boolean }>(`/v1/posts/${encodeURIComponent(postId)}/pin`, {
      method: 'POST',
    });
  }

  // ─── Search ─────────────────────────────────────────────────
  /**
   * GET /search/articles — recherche publique (Meilisearch).
   * `limit` (max 50) et `cursor` (offset opaque) sont respectés par le Go.
   */
  public async searchArticles(
    query: string,
    params?: {
      limit?: number;
      cursor?: string;
      categoryId?: string;
      language?: string;
      sort?: 'relevance' | 'recent' | 'oldest';
    }
  ) {
    const search = new URLSearchParams({ q: query });
    if (params?.limit) search.set('limit', params.limit.toString());
    if (params?.cursor) search.set('cursor', params.cursor);
    if (params?.categoryId) search.set('categoryId', params.categoryId);
    if (params?.language) search.set('language', params.language);
    if (params?.sort) search.set('sort', params.sort);
    return this.request<{
      hits: Array<{
        id?: string;
        title?: string;
        slug?: string;
        publisherId?: string;
        subdomain?: string;
        [k: string]: unknown;
      }>;
      estimatedTotalHits: number;
      nextCursor?: string | null;
    }>(`/search/articles?${search.toString()}`);
  }

  /** GET /search/articles/categories — catégories ayant des articles publiés. */
  public async getArticleSearchCategories() {
    return this.request<{ categories: StudioSearchCategory[] }>('/search/articles/categories');
  }

  /**
   * GET /search/thoughts — recherche de pensées (Meilisearch sémantique).
   * Réponse : `{ thoughts, nextCursor }`.
   */
  public async searchThoughts(
    query: string,
    params?: { limit?: number; cursor?: string; tag?: string; sinceDays?: number }
  ) {
    const search = new URLSearchParams({ q: query });
    if (params?.limit) search.set('limit', params.limit.toString());
    if (params?.cursor) search.set('cursor', params.cursor);
    if (params?.tag) search.set('tag', params.tag);
    if (params?.sinceDays) search.set('sinceDays', params.sinceDays.toString());
    return this.request<{ thoughts: SearchThoughtHit[]; nextCursor?: string | null }>(
      `/search/thoughts?${search.toString()}`
    );
  }

  /** GET /v1/users/search — recherche de comptes (nom / handle), paginée. */
  public async searchUsers(
    query: string,
    params?: { limit?: number; offset?: number; verified?: boolean }
  ) {
    const search = new URLSearchParams({ q: query });
    if (params?.limit) search.set('limit', params.limit.toString());
    if (params?.offset) search.set('offset', params.offset.toString());
    if (params?.verified) search.set('verified', 'true');
    return this.request<SearchUserHit[]>(`/v1/users/search?${search.toString()}`);
  }

  /** GET /v1/discover — étagères éditoriales et algorithmiques. */
  public async getDiscover() {
    return this.request<{ shelves: DiscoverShelf[] }>('/v1/discover');
  }

  // ─── Notifications ────────────────────────────────────────────
  /** GET /v1/notifications — liste paginée (offset via `cursor`). */
  public async getNotifications(params?: { filter?: string; cursor?: number; limit?: number }) {
    const query = new URLSearchParams();
    if (params?.filter) query.set('filter', params.filter);
    if (params?.cursor !== undefined) query.set('cursor', params.cursor.toString());
    if (params?.limit) query.set('limit', params.limit.toString());
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<NotificationResult>(`/v1/notifications${qs}`);
  }

  /** GET /v1/notifications/unread-count. */
  public async getUnreadNotificationCount() {
    return this.request<{ count: number }>('/v1/notifications/unread-count');
  }

  /** POST /v1/notifications/read — marque des notifications comme lues. */
  public async markNotificationsRead(notificationIds?: string[]) {
    return this.request<{ success: boolean }>('/v1/notifications/read', {
      method: 'POST',
      body: JSON.stringify({ notificationIds: notificationIds ?? [] }),
    });
  }

  /**
   * POST /v1/me/sync — synchronise l'utilisateur Supabase avec la base PostgreSQL.
   */
  public async syncUser() {
    return this.request<{ created: boolean; needsOnboarding: boolean }>('/v1/me/sync', {
      method: 'POST',
    });
  }

  // ─── Réglages : profil lecteur, préférences, sécurité ───────────────

  /**
   * GET /v1/me — profil lecteur complet (réglages). ⚠️ Distinct de
   * `/v1/users/me` (MyProfileData) : celui-ci porte email, role,
   * pronouns, onboardingText, compteurs bibliothèque.
   */
  public async getMe() {
    return this.request<ReaderProfileData>('/v1/me');
  }

  /**
   * PATCH /v1/me/profile — met à jour le profil lecteur (name, username,
   * onboardingText [localisation], logoUrl [avatar], pronouns).
   * ⚠️ Le Go applique `username = ""` → inchangé : envoyer undefined
   *    pour ne pas toucher un champ.
   */
  public async updateMyProfile(input: MyProfileUpdateInput) {
    return this.request<ReaderProfileData>('/v1/me/profile', {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  /**
   * PATCH /v1/settings/profile — met à jour le profil de la publication
   * personnelle (heroText [bio], headerImageUrl [bannière], name…).
   * `publisherId` requis (GET /v1/users/me → profile.publisherId).
   */
  public async updatePublisherProfile(publisherId: string, input: PublisherProfileUpdateInput) {
    return this.request<Record<string, unknown>>('/v1/settings/profile', {
      method: 'PATCH',
      body: JSON.stringify({ publisherId, ...input }),
    });
  }

  /** GET /v1/settings/preferences — préférences lecteur (crée les défauts). */
  public async getUserSettings() {
    return this.request<UserSettingsData>('/v1/settings/preferences');
  }

  /** GET /v1/settings/consent — choix de traceurs du lecteur. */
  public async getConsentPreferences() {
    return this.request<ConsentPreferencesData>('/v1/settings/consent');
  }

  /** PATCH /v1/settings/consent — enregistre le choix de traceurs. */
  public async updateConsentPreferences(input: {
    analytics: boolean;
    personalization?: boolean;
    marketing?: boolean;
    version?: string;
  }) {
    return this.request<ConsentPreferencesData>('/v1/settings/consent', {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  /** PATCH /v1/settings/preferences — merge partiel validé par le Go. */
  public async updateUserSettings(patch: UserSettingsPatch) {
    return this.request<UserSettingsData>('/v1/settings/preferences', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  }

  /** GET /v1/notifications/preferences — toggles email/push. */
  public async getNotificationPreferences() {
    return this.request<{ preferences: NotificationPreferenceFlags }>(
      '/v1/notifications/preferences'
    );
  }

  /** PATCH /v1/notifications/preferences — merge partiel (clés booléennes). */
  public async updateNotificationPreferences(patch: NotificationPrefsPatch) {
    return this.request<{ preferences: NotificationPreferenceFlags }>(
      '/v1/notifications/preferences',
      { method: 'PATCH', body: JSON.stringify(patch) }
    );
  }

  /** GET /v1/me/muted-words — mots masqués du fil. */
  public async getMutedWords() {
    return this.request<{ words: string[] }>('/v1/me/muted-words');
  }

  /** POST /v1/me/muted-words — bascule un mot masqué. Body : { word }. */
  public async toggleMutedWord(word: string) {
    return this.request<{ muted: boolean; word: string }>('/v1/me/muted-words', {
      method: 'POST',
      body: JSON.stringify({ word }),
    });
  }

  /** GET /v1/me/blocked-users — utilisateurs bloqués. */
  public async getBlockedUsers() {
    return this.request<{ users: SocialControlUser[] }>('/v1/me/blocked-users');
  }

  /** GET /v1/me/muted-users — utilisateurs masqués. */
  public async getMutedUsers() {
    return this.request<{ users: SocialControlUser[] }>('/v1/me/muted-users');
  }

  /** POST /v1/me/blocked-users/{id}/toggle — bloque/débloque. */
  public async toggleBlockedUser(userId: string) {
    return this.request<{ blocked: boolean }>(
      `/v1/me/blocked-users/${encodeURIComponent(userId)}/toggle`,
      { method: 'POST', body: '{}' }
    );
  }

  /** POST /v1/me/muted-users/{id}/toggle — masque/démasque. */
  public async toggleMutedUser(userId: string) {
    return this.request<{ muted: boolean }>(
      `/v1/me/muted-users/${encodeURIComponent(userId)}/toggle`,
      { method: 'POST', body: '{}' }
    );
  }

  /** GET /v1/me/account-deletion-request — dernière demande (nil si aucune). */
  public async getDeletionRequest() {
    return this.request<DeletionRequestData | null>('/v1/me/account-deletion-request');
  }

  /** POST /v1/me/account-deletion-request — demande de suppression (idempotent). */
  public async requestAccountDeletion() {
    return this.request<DeletionRequestData>('/v1/me/account-deletion-request', {
      method: 'POST',
      body: '{}',
    });
  }

  /** DELETE /v1/me/account-deletion-request — annule les demandes PENDING. */
  public async cancelAccountDeletion() {
    return this.request<{ success: boolean }>('/v1/me/account-deletion-request', {
      method: 'DELETE',
    });
  }

  /** GET /v1/me/data-export — export GDPR complet (JSON brut). */
  public async exportAccountData() {
    return this.request<Record<string, unknown>>('/v1/me/data-export');
  }

  /**
   * POST /v1/me/password-change — change le mot de passe (réauthentification
   * par mot de passe courant requise ; 12-128 caractères).
   */
  public async changePassword(currentPassword: string, newPassword: string) {
    return this.request<{ success: boolean }>('/v1/me/password-change', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  }

  /** GET /v1/me/sessions — sessions OAuth actives. */
  public async getSessions() {
    return this.request<{ sessions: AccountSessionData[] }>('/v1/me/sessions');
  }

  /** DELETE /v1/me/sessions/{id} — révoque une session. */
  public async revokeSession(sessionId: string) {
    return this.request<{ success: boolean }>(`/v1/me/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
    });
  }

  /** POST /v1/me/sessions/revoke-others — déconnecte les autres sessions. */
  public async revokeOtherSessions() {
    return this.request<{ success: boolean }>('/v1/me/sessions/revoke-others', {
      method: 'POST',
      body: '{}',
    });
  }

  /** POST /v1/me/sessions/revoke-all — déconnecte toutes les sessions sauf la courante. */
  public async revokeAllSessions() {
    return this.request<{ success: boolean }>('/v1/me/sessions/revoke-all', {
      method: 'POST',
      body: '{}',
    });
  }

  // ─── User Profile & Follows ─────────────────────────────────
  /**
   * GET /v1/users/me — profil courant complet (enveloppé `data`).
   */
  public async getMyProfile() {
    return this.request<MyProfileData>('/v1/users/me');
  }

  /**
   * GET /v1/users/{username} — profil public d'une publication
   * (résolue par slug OU subdomain). ⚠️ `data.id` = publisherId.
   */
  public async getUserProfile(username: string) {
    return this.request<PublicProfileData>(`/v1/users/${encodeURIComponent(username)}`);
  }

  /**
   * GET /v1/users/{username}/articles — articles publiés d'une publication
   * (profil), paginés. Même shape que le feed d'articles.
   */
  public async getProfileArticles(username: string, params?: { cursor?: string; limit?: number }) {
    const query = new URLSearchParams();
    if (params?.cursor) query.set('cursor', params.cursor);
    if (params?.limit) query.set('limit', params.limit.toString());
    const queryString = query.toString() ? `?${query.toString()}` : '';
    return this.request<ArticleFeedResult>(
      `/v1/users/${encodeURIComponent(username)}/articles${queryString}`
    );
  }

  /**
   * GET /v1/users/{username}/posts — pensées publiques d'un utilisateur
   * (profil), paginées. ⚠️ Renvoie des `FeedSlice` comme /v1/feed.
   */
  public async getUserPosts(username: string, params?: { cursor?: string; limit?: number }) {
    const query = new URLSearchParams();
    if (params?.cursor) query.set('cursor', params.cursor);
    if (params?.limit) query.set('limit', params.limit.toString());
    const queryString = query.toString() ? `?${query.toString()}` : '';
    return this.request<FeedResult>(
      `/v1/users/${encodeURIComponent(username)}/posts${queryString}`
    );
  }

  /**
   * GET /v1/users/{username}/replies — réponses publiques d'un utilisateur
   * (onglet « Réponses » du profil), paginées par curseur opaque.
   */
  public async getUserReplies(username: string, params?: { cursor?: string; limit?: number }) {
    const query = new URLSearchParams();
    if (params?.cursor) query.set('cursor', params.cursor);
    if (params?.limit) query.set('limit', params.limit.toString());
    const queryString = query.toString() ? `?${query.toString()}` : '';
    return this.request<FeedResult>(
      `/v1/users/${encodeURIComponent(username)}/replies${queryString}`
    );
  }

  /**
   * GET /v1/users/{username}/followers — abonnés d'un profil, paginés.
   */
  public async getUserFollowers(username: string, params?: { cursor?: number; limit?: number }) {
    const query = new URLSearchParams();
    if (params?.cursor !== undefined) query.set('cursor', params.cursor.toString());
    if (params?.limit) query.set('limit', params.limit.toString());
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<FollowPage>(`/v1/users/${encodeURIComponent(username)}/followers${qs}`);
  }

  /**
   * GET /v1/users/{username}/following — abonnements d'un profil, paginés.
   */
  public async getUserFollowing(username: string, params?: { cursor?: number; limit?: number }) {
    const query = new URLSearchParams();
    if (params?.cursor !== undefined) query.set('cursor', params.cursor.toString());
    if (params?.limit) query.set('limit', params.limit.toString());
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<FollowPage>(`/v1/users/${encodeURIComponent(username)}/following${qs}`);
  }

  /**
   * POST /v1/users/{publisherId}/follow — toggle follow.
   * ⚠️ `id` = publisherId (pas userId). Réponse `{following, followersCount}`.
   */
  public async toggleFollowUser(publisherId: string) {
    return this.request<{ following: boolean; requested?: boolean; followersCount: number }>(
      `/v1/users/${encodeURIComponent(publisherId)}/follow`,
      {
        method: 'POST',
      }
    );
  }

  /** GET /v1/me/follow-requests — demandes d'abonnement en attente (compte privé). */
  public async getFollowRequests(params?: { limit?: number; cursor?: number }) {
    const query = new URLSearchParams();
    if (params?.limit) query.set('limit', params.limit.toString());
    if (params?.cursor !== undefined) query.set('cursor', params.cursor.toString());
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<FollowRequestsPage>(`/v1/me/follow-requests${qs}`);
  }

  /** POST /v1/me/follow-requests/{id}/accept — accepte une demande d'abonnement. */
  public async acceptFollowRequest(requestId: string) {
    return this.request<{ success: boolean }>(
      `/v1/me/follow-requests/${encodeURIComponent(requestId)}/accept`,
      { method: 'POST' }
    );
  }

  /** POST /v1/me/follow-requests/{id}/reject — refuse une demande d'abonnement. */
  public async rejectFollowRequest(requestId: string) {
    return this.request<{ success: boolean }>(
      `/v1/me/follow-requests/${encodeURIComponent(requestId)}/reject`,
      { method: 'POST' }
    );
  }

  /** POST /v1/tracking/reading-session — enregistre une session de lecture. */
  public async recordReadingSession(input: ReadingSessionInput) {
    return this.request<{ success: boolean; updatedCompletionRate?: number }>(
      '/v1/tracking/reading-session',
      { method: 'POST', body: JSON.stringify(input) }
    );
  }

  /** GET /v1/legal — sommaire public des documents légaux publiés. */
  public async getLegalDocuments(locale: string) {
    const query = new URLSearchParams({ locale });
    return this.request<{ items: LegalDocumentSummary[]; count?: number }>(
      `/v1/legal?${query.toString()}`
    );
  }

  /** GET /v1/legal/{slug} — document légal publié complet (markdown). */
  public async getLegalDocument(slug: string, locale: string) {
    const query = new URLSearchParams({ locale });
    return this.request<LegalDocumentFull>(
      `/v1/legal/${encodeURIComponent(slug)}?${query.toString()}`
    );
  }

  // ─── Articles (paywall) ─────────────────────────────────────
  /**
   * GET /v1/articles/{slug}?publisherId= — lecture publique d'un article.
   * ⚠️ `publisherId` REQUIS (sinon 400). Le contenu est tronqué côté
   *    serveur si paywall non débloqué (zéro-fuite).
   */
  public async getArticle(slug: string, publisherId: string) {
    const query = new URLSearchParams({ publisherId });
    return this.request<ArticleData>(
      `/v1/articles/${encodeURIComponent(slug)}?${query.toString()}`
    );
  }

  /**
   * GET /v1/articles/{id}/comments — commentaires de niveau 1 (curseur stable).
   */
  public async getArticleComments(articleId: string, params?: { cursor?: string; limit?: number }) {
    const query = new URLSearchParams();
    if (params?.cursor) query.set('cursor', params.cursor);
    if (params?.limit) query.set('limit', params.limit.toString());
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<CommentsPage>(
      `/v1/articles/${encodeURIComponent(articleId)}/comments${qs}`
    );
  }

  /** POST /v1/articles/{id}/comments — ajoute un commentaire ou une réponse. */
  public async postArticleComment(articleId: string, content: string, parentId?: string | null) {
    return this.request<ArticleCommentItem>(
      `/v1/articles/${encodeURIComponent(articleId)}/comments`,
      { method: 'POST', body: JSON.stringify({ content, parentId: parentId ?? null }) }
    );
  }

  /** DELETE /v1/articles/comments/{id} — supprime son commentaire (tombstone). */
  public async deleteArticleComment(commentId: string) {
    return this.request<{ success: boolean }>(
      `/v1/articles/comments/${encodeURIComponent(commentId)}`,
      { method: 'DELETE' }
    );
  }

  /**
   * GET /v1/posts/{id}/replies — réponses d'un commentaire / d'une pensée.
   * `scope=children` pour les réponses directes (curseur stable).
   */
  public async getPostReplies(
    postId: string,
    params?: { scope?: 'children' | 'thread'; cursor?: string; limit?: number }
  ) {
    const query = new URLSearchParams({ scope: params?.scope ?? 'children' });
    if (params?.cursor) query.set('cursor', params.cursor);
    if (params?.limit) query.set('limit', params.limit.toString());
    return this.request<CommentsPage>(
      `/v1/posts/${encodeURIComponent(postId)}/replies?${query.toString()}`
    );
  }

  /**
   * GET /v1/articles/short/{code} — résolution d'un article par son code court.
   */
  public async getArticleByShortCode(code: string) {
    return this.request<ArticleData>(`/v1/articles/short/${encodeURIComponent(code)}`);
  }

  /**
   * GET /v1/articles/{id}/similar — recommandations sémantiques (pgvector).
   * Retourne une liste vide tant que le worker d'embedding n'a pas indexé.
   */
  public async getSimilarArticles(articleId: string, limit = 6) {
    const query = new URLSearchParams({ limit: limit.toString() });
    return this.request<SimilarArticlesResult>(
      `/v1/articles/${encodeURIComponent(articleId)}/similar?${query.toString()}`
    );
  }

  // ─── Bibliothèque (bookmarks + surlignages) ────────────────
  /**
   * GET /v1/bookmarks — articles sauvegardés du lecteur (bibliothèque), paginés.
   */
  public async getBookmarks(params?: { offset?: number; limit?: number }) {
    const query = new URLSearchParams();
    if (params?.offset) query.set('offset', params.offset.toString());
    if (params?.limit) query.set('limit', params.limit.toString());
    const queryString = query.toString() ? `?${query.toString()}` : '';
    return this.request<BookmarkItem[]>(`/v1/bookmarks${queryString}`);
  }

  /**
   * GET /v1/me/highlights — mes surlignages (bibliothèque), paginés.
   */
  public async getMyHighlights(params?: { offset?: number; limit?: number }) {
    const query = new URLSearchParams();
    if (params?.offset) query.set('offset', params.offset.toString());
    if (params?.limit) query.set('limit', params.limit.toString());
    const queryString = query.toString() ? `?${query.toString()}` : '';
    return this.request<MyHighlight[]>(`/v1/me/highlights${queryString}`);
  }

  /**
   * GET /v1/me/reading-history — sessions de lecture des N derniers jours
   * (dédupliquées par article côté Go, les plus récentes d'abord, max 100).
   * `days` défaut : 14 côté Go (max 365). Réponse : `{ sessions, count }`.
   */
  public async getMyReadingHistory(params?: { days?: number }) {
    const query = new URLSearchParams();
    if (params?.days) query.set('days', params.days.toString());
    const queryString = query.toString() ? `?${query.toString()}` : '';
    return this.request<ReadingHistoryResult>(`/v1/me/reading-history${queryString}`);
  }

  // ─── Highlights (surlignage d'article) ──────────────────────
  /**
   * GET /v1/articles/{id}/highlights — surlignages d'un article
   * (publics + les siens), avec état upvote du viewer.
   */
  public async getArticleHighlights(articleId: string) {
    return this.request<Highlight[]>(`/v1/articles/${encodeURIComponent(articleId)}/highlights`);
  }

  /**
   * GET /v1/articles/{id}/document — document canonique (blocs + texte
   * plat + fenêtres par segment). Base des ancres des surlignages.
   * Tranche 1-d : le mobile rend depuis les blocs, peint par offsets.
   */
  public async getArticleDocument(articleId: string) {
    return this.request<CanonicalDocument>(
      `/v1/articles/${encodeURIComponent(articleId)}/document`
    );
  }

  /**
   * POST /v1/articles/{id}/highlights — crée un surlignage.
   * Body : { text, note?, isPublic? }.
   */
  public async createHighlight(
    articleId: string,
    data: {
      text: string;
      note?: string | null;
      isPublic?: boolean;
      quoteOrdinal?: number;
    }
  ) {
    return this.request<Highlight>(`/v1/articles/${encodeURIComponent(articleId)}/highlights`, {
      method: 'POST',
      body: JSON.stringify({
        text: data.text,
        note: data.note ?? null,
        isPublic: data.isPublic ?? false,
        ...(data.quoteOrdinal !== undefined ? { quoteOrdinal: data.quoteOrdinal } : {}),
      }),
    });
  }

  /**
   * DELETE /v1/highlights/{id} — supprime un de ses surlignages.
   */
  public async deleteHighlight(highlightId: string) {
    return this.request<{ success: boolean }>(`/v1/highlights/${encodeURIComponent(highlightId)}`, {
      method: 'DELETE',
    });
  }

  /**
   * PATCH /v1/highlights/{id} — met à jour la note et/ou la visibilité d'un
   * de ses surlignages (champs optionnels : seuls ceux fournis sont modifiés).
   */
  public async updateHighlight(
    highlightId: string,
    data: { note?: string | null; isPublic?: boolean }
  ) {
    return this.request<Highlight>(`/v1/highlights/${encodeURIComponent(highlightId)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        ...(data.note !== undefined ? { note: data.note } : {}),
        ...(data.isPublic !== undefined ? { isPublic: data.isPublic } : {}),
      }),
    });
  }

  /**
   * POST /v1/highlights/{id}/upvote — toggle upvote d'un surlignage.
   */
  public async toggleHighlightUpvote(highlightId: string) {
    return this.request<{ upvoted: boolean; upvotesCount: number }>(
      `/v1/highlights/${encodeURIComponent(highlightId)}/upvote`,
      { method: 'POST' }
    );
  }

  /**
   * GET /v1/highlights/{id}/comments — commentaires d'un surlignage.
   */
  public async getHighlightComments(highlightId: string) {
    return this.request<AnnotationComment[]>(
      `/v1/highlights/${encodeURIComponent(highlightId)}/comments`
    );
  }

  /**
   * POST /v1/highlights/{id}/comments — ajoute un commentaire d'annotation.
   */
  public async createHighlightComment(highlightId: string, content: string) {
    return this.request<AnnotationComment>(
      `/v1/highlights/${encodeURIComponent(highlightId)}/comments`,
      { method: 'POST', body: JSON.stringify({ content }) }
    );
  }

  /** DELETE /v1/highlights/comments/{commentId} — supprime son commentaire d'annotation. */
  public async deleteHighlightComment(commentId: string) {
    return this.request<{ success: boolean }>(
      `/v1/highlights/comments/${encodeURIComponent(commentId)}`,
      { method: 'DELETE' }
    );
  }

  // ─── Studio créateur (articles, agenda, audience, revenus) ───────
  /** GET /v1/articles?publisherId= — liste CMS (brouillons inclus, session JWT). */
  public async listStudioArticles(params: {
    publisherId: string;
    workspaceType?: 'PERSONAL' | 'MEDIA';
    period?: string;
  }) {
    const query = new URLSearchParams({ publisherId: params.publisherId });
    if (params.workspaceType) query.set('workspaceType', params.workspaceType);
    if (params.period) query.set('period', params.period);
    return this.request<StudioArticle[]>(`/v1/articles?${query.toString()}`);
  }

  /** GET /v1/articles/by-id/{id} — article éditeur complet (contenu + méta). */
  public async getStudioArticle(articleId: string) {
    return this.request<StudioArticle>(`/v1/articles/by-id/${encodeURIComponent(articleId)}`);
  }

  /** GET /v1/categories?publisherId= — catégories du workspace. */
  public async getStudioCategories(publisherId: string) {
    const query = new URLSearchParams({ publisherId });
    return this.request<StudioCategory[]>(`/v1/categories?${query.toString()}`);
  }

  /** GET /v1/articles/capabilities?publisherId= — droits d'édition du workspace. */
  public async getStudioArticleCapabilities(publisherId: string) {
    const query = new URLSearchParams({ publisherId });
    return this.request<StudioArticleCapabilities>(`/v1/articles/capabilities?${query.toString()}`);
  }

  /** POST /v1/articles — crée un article (brouillon par défaut, Markdown accepté). */
  public async createArticle(input: StudioArticleInput) {
    return this.request<StudioArticle>('/v1/articles', {
      method: 'POST',
      body: JSON.stringify({
        ...input,
        contentFormat: input.contentFormat ?? 'markdown',
        published: input.published ?? false,
      }),
    });
  }

  /** PATCH /v1/articles/{id} — met à jour un article. */
  public async updateArticle(articleId: string, input: StudioArticleInput) {
    return this.request<StudioArticle>(`/v1/articles/${encodeURIComponent(articleId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ ...input, contentFormat: input.contentFormat ?? 'markdown' }),
    });
  }

  /** DELETE /v1/articles/{id}?activePublisherId= — supprime un article. */
  public async deleteArticle(articleId: string, activePublisherId?: string) {
    const qs = activePublisherId
      ? `?activePublisherId=${encodeURIComponent(activePublisherId)}`
      : '';
    return this.request<{ success: boolean }>(
      `/v1/articles/${encodeURIComponent(articleId)}${qs}`,
      { method: 'DELETE' }
    );
  }

  /** POST /v1/articles/{id}/schedule — programme ou annule (scheduledAt: null). */
  public async scheduleArticle(articleId: string, scheduledAt: string | null) {
    return this.request<{ scheduled: boolean; scheduledAt: string | null }>(
      `/v1/articles/${encodeURIComponent(articleId)}/schedule`,
      { method: 'POST', body: JSON.stringify({ scheduledAt }) }
    );
  }

  /** POST /v1/articles/{id}/unpublish — repasse un article publié en brouillon. */
  public async unpublishArticle(articleId: string) {
    return this.request<{ published: boolean }>(
      `/v1/articles/${encodeURIComponent(articleId)}/unpublish`,
      { method: 'POST' }
    );
  }

  /** POST /v1/articles/{id}/discard-draft — abandonne les modifications non publiées. */
  public async discardArticleDraft(articleId: string) {
    return this.request<StudioArticle>(
      `/v1/articles/${encodeURIComponent(articleId)}/discard-draft`,
      { method: 'POST' }
    );
  }

  /** GET /v1/articles/{id}/snapshots — historique des versions textuelles d'un article. */
  public async listArticleSnapshots(articleId: string) {
    return this.request<ArticleSnapshotItem[]>(
      `/v1/articles/${encodeURIComponent(articleId)}/snapshots`
    );
  }

  /** POST /v1/articles/{id}/snapshots/{snapshotId}/restore — restaure une version antérieure. */
  public async restoreArticleSnapshot(articleId: string, snapshotId: string) {
    return this.request<{ success: boolean }>(
      `/v1/articles/${encodeURIComponent(articleId)}/snapshots/${encodeURIComponent(snapshotId)}/restore`,
      { method: 'POST' }
    );
  }

  /** GET /v1/articles/{id}/events — journal chronologique de publication d'un article. */
  public async listArticleEvents(articleId: string, limit = 100) {
    const query = new URLSearchParams({ limit: String(limit) });
    return this.request<ArticleEventItem[]>(
      `/v1/articles/${encodeURIComponent(articleId)}/events?${query.toString()}`
    );
  }

  /** PATCH /v1/articles/{id}/download — autorise ou interdit le téléchargement hors-ligne. */
  public async setArticleAllowDownload(articleId: string, allowDownload: boolean) {
    return this.request<{ id: string; allowDownload: boolean }>(
      `/v1/articles/${encodeURIComponent(articleId)}/download`,
      { method: 'PATCH', body: JSON.stringify({ allowDownload }) }
    );
  }

  /** POST /v1/articles/{id}/review — approuve ou renvoie une soumission (media:review). */
  public async reviewArticle(articleId: string, input: { approve: boolean; comment?: string }) {
    return this.request<StudioArticle | { success: boolean }>(
      `/v1/articles/${encodeURIComponent(articleId)}/review`,
      { method: 'POST', body: JSON.stringify(input) }
    );
  }

  /** GET /v1/articles/{id}/review-feedback — dernier retour éditorial d'un article. */
  public async getArticleReviewFeedback(articleId: string) {
    return this.request<ArticleReviewFeedback | { feedback: null }>(
      `/v1/articles/${encodeURIComponent(articleId)}/review-feedback`
    );
  }

  /** POST /v1/articles/{id}/transfer — transfère un article vers une autre publication. */
  public async transferArticle(articleId: string, input: TransferArticleInput) {
    return this.request<StudioArticle>(`/v1/articles/${encodeURIComponent(articleId)}/transfer`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  /** POST /v1/articles/{id}/fork-personal — crée ou récupère une copie personnelle. */
  public async forkArticleToPersonal(articleId: string, snapshotId?: string) {
    return this.request<ForkPersonalResult>(
      `/v1/articles/${encodeURIComponent(articleId)}/fork-personal`,
      {
        method: 'POST',
        body: JSON.stringify(snapshotId ? { snapshotId } : {}),
      }
    );
  }

  /** POST /v1/articles/{id}/submit-revision — propose la révision personnelle au média d'origine. */
  public async submitArticleRevision(articleId: string) {
    return this.request<SubmitRevisionResult>(
      `/v1/articles/${encodeURIComponent(articleId)}/submit-revision`,
      { method: 'POST', body: '{}' }
    );
  }

  /** POST /v1/articles/{id}/send-email — déclenche l'envoi newsletter de l'article publié. */
  public async sendArticleEmail(
    articleId: string,
    input: { subject?: string; previewText?: string; isMajorUpdate?: boolean } = {}
  ) {
    return this.request<{ ok: boolean }>(
      `/v1/articles/${encodeURIComponent(articleId)}/send-email`,
      { method: 'POST', body: JSON.stringify(input) }
    );
  }

  /** POST /v1/articles/{id}/test-email — envoie un aperçu email à l'auteur connecté. */
  public async sendArticleTestEmail(articleId: string) {
    return this.request<{ ok: boolean }>(
      `/v1/articles/${encodeURIComponent(articleId)}/test-email`,
      { method: 'POST', body: '{}' }
    );
  }

  /** GET /v1/analytics/dashboard?publisherId= — tableau de bord créateur. */
  public async getAnalyticsDashboard(publisherId: string, workspaceType?: 'PERSONAL' | 'MEDIA') {
    const query = new URLSearchParams({ publisherId });
    if (workspaceType) query.set('workspaceType', workspaceType);
    return this.request<StudioDashboardData>(`/v1/analytics/dashboard?${query.toString()}`);
  }

  /** GET /v1/agenda?publisherId= — agenda éditorial (articles, idées, échéances). */
  public async getAgenda(publisherId?: string) {
    const qs = publisherId ? `?publisherId=${encodeURIComponent(publisherId)}` : '';
    return this.request<StudioAgendaPayload>(`/v1/agenda${qs}`);
  }

  /** POST /v1/agenda/entries — crée une idée ou une échéance. */
  public async createAgendaEntry(input: {
    publisherId: string;
    kind: 'idea' | 'deadline';
    title: string;
    notes?: string;
    dueAt?: string;
  }) {
    return this.request<StudioAgendaItem>('/v1/agenda/entries', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  /** PATCH /v1/agenda/entries/{id} — modifie une idée ou une échéance. */
  public async updateAgendaEntry(
    entryId: string,
    patch: { title?: string; notes?: string; dueAt?: string }
  ) {
    return this.request<StudioAgendaItem>(`/v1/agenda/entries/${encodeURIComponent(entryId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  }

  /** DELETE /v1/agenda/entries/{id} — supprime une idée ou une échéance. */
  public async deleteAgendaEntry(entryId: string) {
    return this.request<{ deleted: boolean }>(`/v1/agenda/entries/${encodeURIComponent(entryId)}`, {
      method: 'DELETE',
    });
  }

  /** GET /v1/billing/tiers?publisherId= — formules publiques d'une publication. */
  public async getBillingTiers(publisherId: string) {
    const query = new URLSearchParams({ publisherId });
    return this.request<{ tiers: StudioBillingTier[] }>(`/v1/billing/tiers?${query.toString()}`);
  }

  /** POST /v1/billing/checkout — URL Stripe Checkout (Plus ou formule). */
  public async startCheckout(input: {
    plan: 'plus' | 'publication';
    publisherId?: string;
    tierId?: string;
    interval?: 'month' | 'year';
  }) {
    return this.request<{ url: string }>('/v1/billing/checkout', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  /** POST /v1/billing/tiers?publisherId= — crée une formule. */
  public async createBillingTier(input: {
    publisherId: string;
    name: string;
    description?: string;
    monthlyPriceCents: number;
    yearlyPriceCents?: number | null;
  }) {
    const query = new URLSearchParams({ publisherId: input.publisherId });
    const body = {
      name: input.name,
      description: input.description,
      monthlyPriceCents: input.monthlyPriceCents,
      yearlyPriceCents: input.yearlyPriceCents,
    };
    return this.request<StudioBillingTier>(`/v1/billing/tiers?${query.toString()}`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  /** GET /v1/billing/connect/status?publisherId= — état Stripe Connect. */
  public async getStripeConnectStatus(publisherId: string) {
    const query = new URLSearchParams({ publisherId });
    return this.request<StudioConnectStatus>(`/v1/billing/connect/status?${query.toString()}`);
  }

  /** POST /v1/billing/connect?publisherId= — ouvre l'onboarding Stripe Connect. */
  public async startStripeConnect(publisherId: string) {
    const query = new URLSearchParams({ publisherId });
    return this.request<{ url: string; stripeAccountId: string }>(
      `/v1/billing/connect?${query.toString()}`,
      { method: 'POST', body: '{}' }
    );
  }

  /** GET /v1/billing/creator/earnings?publisherId= — gains et versements. */
  public async getCreatorEarnings(publisherId: string) {
    const query = new URLSearchParams({ publisherId });
    return this.request<StudioCreatorEarnings>(`/v1/billing/creator/earnings?${query.toString()}`);
  }

  /** POST /v1/billing/portal — portail de facturation Stripe. */
  public async openBillingPortal() {
    return this.request<{ url: string }>('/v1/billing/portal', {
      method: 'POST',
      body: '{}',
    });
  }

  /** GET /v1/analytics/audience/subscribers?publisherId= — liste des abonnés. */
  public async getSubscribers(publisherId: string) {
    const query = new URLSearchParams({ publisherId });
    return this.request<{ subscribers: StudioSubscriber[] }>(
      `/v1/analytics/audience/subscribers?${query.toString()}`
    );
  }

  /** GET /v1/newsletters?publisherId= — numéros de newsletter. */
  public async getNewsletterIssues(publisherId: string) {
    const query = new URLSearchParams({ publisherId });
    return this.request<{ items: StudioNewsletterIssue[] }>(`/v1/newsletters?${query.toString()}`);
  }

  /** GET /v1/newsletters/stats?publisherId= — clics suivis des e-mails. */
  public async getNewsletterStats(publisherId: string) {
    const query = new URLSearchParams({ publisherId });
    return this.request<StudioNewsletterStats>(`/v1/newsletters/stats?${query.toString()}`);
  }

  /** GET /v1/media-assets — médiathèque du compte (paginée). */
  public async listMediaAssets(params?: {
    q?: string;
    targetType?: string;
    offset?: number;
    limit?: number;
  }) {
    const query = new URLSearchParams();
    if (params?.q) query.set('q', params.q);
    if (params?.targetType) query.set('targetType', params.targetType);
    if (params?.offset) query.set('offset', params.offset.toString());
    if (params?.limit) query.set('limit', params.limit.toString());
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<{ items: StudioMediaAsset[]; nextOffset: number; hasMore: boolean }>(
      `/v1/media-assets${qs}`
    );
  }

  /** GET /v1/settings/publisher?publisherId= — réglages de la publication. */
  public async getPublisherSettings(publisherId: string) {
    const query = new URLSearchParams({ publisherId });
    return this.request<StudioPublisherSettings>(`/v1/settings/publisher?${query.toString()}`);
  }

  /** PATCH /v1/settings/publisher — met à jour profil, domaine, navigation et réseaux. */
  public async updatePublisherSettings(input: {
    publisherId: string;
    profile?: Record<string, unknown>;
    subdomain?: string;
    customDomain?: string | null;
    navigation?: { label: string; url: string }[];
    socialLinks?: { platform: string; url: string }[];
  }) {
    return this.request<StudioPublisherSettings>('/v1/settings/publisher', {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  /** GET /v1/settings/subdomain/check?subdomain= — disponibilité d'un sous-domaine. */
  public async checkSubdomain(subdomain: string) {
    return this.request<{ available: boolean; reason?: string }>(
      `/v1/settings/subdomain/check?subdomain=${encodeURIComponent(subdomain)}`
    );
  }

  /** POST /v1/media — crée une publication média (owner du média). */
  public async createMedia(input: { name: string; slug: string; bio?: string; logoUrl?: string }) {
    return this.request<{ id: string; publisherId: string }>('/v1/media', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  /** PATCH /v1/media/{id}/settings — identité, thème avancé, SEO et domaine d'un média. */
  public async updateMediaSettings(mediaId: string, input: StudioMediaSettingsInput) {
    return this.request<{
      success: boolean;
      publisher: StudioMediaDetailResponse['media']['publisher'];
    }>(`/v1/media/${encodeURIComponent(mediaId)}/settings`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  /** GET /v1/media/{id} — détail d'un média (membres, rôle, droits). */
  public async getMedia(mediaId: string) {
    return this.request<StudioMediaDetailResponse>(`/v1/media/${encodeURIComponent(mediaId)}`);
  }

  /** GET /v1/media/{id}/audit — journal d'activité paginé et filtrable. */
  public async getMediaAuditLog(
    mediaId: string,
    params?: { limit?: number; offset?: number; category?: string; q?: string }
  ) {
    const query = new URLSearchParams();
    if (params?.limit !== undefined) query.set('limit', params.limit.toString());
    if (params?.offset !== undefined) query.set('offset', params.offset.toString());
    if (params?.category) query.set('category', params.category);
    if (params?.q) query.set('q', params.q);
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<StudioMediaAuditPage>(
      `/v1/media/${encodeURIComponent(mediaId)}/audit${qs}`
    );
  }

  /** POST /v1/media/{id}/invites — invite un compte par @username. */
  public async inviteMediaMember(mediaId: string, username: string, role = 'writer') {
    return this.request<{ success: boolean; alreadyMember?: boolean; userId?: string }>(
      `/v1/media/${encodeURIComponent(mediaId)}/invites`,
      { method: 'POST', body: JSON.stringify({ username, role }) }
    );
  }

  /** GET /v1/media/invites/pending — invitations en attente du compte. */
  public async listPendingMediaInvites() {
    return this.request<{ items: StudioPendingMediaInvite[] }>('/v1/media/invites/pending');
  }

  /** POST /v1/media/{id}/join — accepte une invitation en attente. */
  public async acceptMediaInvite(mediaId: string) {
    return this.request<{ success: boolean; role?: string }>(
      `/v1/media/${encodeURIComponent(mediaId)}/join`,
      { method: 'POST', body: '{}' }
    );
  }

  /** PATCH /v1/media/{id}/members/{userId} — change le rôle d'un membre. */
  public async updateMediaMemberRole(mediaId: string, userId: string, role: string) {
    return this.request<{ success: boolean }>(
      `/v1/media/${encodeURIComponent(mediaId)}/members/${encodeURIComponent(userId)}`,
      { method: 'PATCH', body: JSON.stringify({ role }) }
    );
  }

  /** PATCH /v1/media/{id}/members/{userId}/permissions — permissions fines. */
  public async updateMediaMemberPermissions(
    mediaId: string,
    userId: string,
    permissions: string[]
  ) {
    return this.request<{ success: boolean }>(
      `/v1/media/${encodeURIComponent(mediaId)}/members/${encodeURIComponent(userId)}/permissions`,
      { method: 'PATCH', body: JSON.stringify({ permissions }) }
    );
  }

  /** DELETE /v1/media/{id}/members/{userId} — retire un membre ou révoque une invitation. */
  public async removeMediaMember(mediaId: string, userId: string) {
    return this.request<{ success: boolean }>(
      `/v1/media/${encodeURIComponent(mediaId)}/members/${encodeURIComponent(userId)}`,
      { method: 'DELETE' }
    );
  }

  /** POST /v1/media/{id}/links — crée un lien d'invitation partageable. */
  public async createMediaInviteLink(
    mediaId: string,
    input: { role?: string; expiresInHours?: number; maxUses?: number } = {}
  ) {
    return this.request<{ success: boolean; link: StudioMediaInviteLink }>(
      `/v1/media/${encodeURIComponent(mediaId)}/links`,
      { method: 'POST', body: JSON.stringify(input) }
    );
  }

  /** GET /v1/media/{id}/links — liens d'invitation du média. */
  public async listMediaInviteLinks(mediaId: string) {
    return this.request<{ links: StudioMediaInviteLink[] }>(
      `/v1/media/${encodeURIComponent(mediaId)}/links`
    );
  }

  /** POST /v1/media/{id}/links/{linkId}/revoke — révoque un lien d'invitation. */
  public async revokeMediaInviteLink(mediaId: string, linkId: string) {
    return this.request<{ success: boolean }>(
      `/v1/media/${encodeURIComponent(mediaId)}/links/${encodeURIComponent(linkId)}/revoke`,
      { method: 'POST' }
    );
  }

  /** GET /v1/media/invites/link/{token} — aperçu d'un lien d'invitation. */
  public async getMediaInviteLinkPreview(token: string) {
    return this.request<StudioMediaLinkPreview>(
      `/v1/media/invites/link/${encodeURIComponent(token)}`
    );
  }

  /** POST /v1/media/invites/link/{token}/join — rejoindre un média par lien. */
  public async joinMediaInviteLink(token: string) {
    return this.request<StudioMediaJoinResult>(
      `/v1/media/invites/link/${encodeURIComponent(token)}/join`,
      { method: 'POST', body: '{}' }
    );
  }

  /** GET /v1/media/{id}/api-keys — clés API du média. */
  public async listMediaApiKeys(mediaId: string) {
    return this.request<{ keys: StudioMediaApiKey[] }>(
      `/v1/media/${encodeURIComponent(mediaId)}/api-keys`
    );
  }

  /** POST /v1/media/{id}/api-keys — crée une clé (secret affiché une seule fois). */
  public async createMediaApiKey(mediaId: string, name: string, scopes: string[]) {
    return this.request<StudioMediaApiKeyCreated>(
      `/v1/media/${encodeURIComponent(mediaId)}/api-keys`,
      { method: 'POST', body: JSON.stringify({ name, scopes }) }
    );
  }

  /** PATCH /v1/media/{id}/api-keys/{keyId} — renomme une clé API. */
  public async updateMediaApiKey(mediaId: string, keyId: string, name: string) {
    return this.request<{ success: boolean }>(
      `/v1/media/${encodeURIComponent(mediaId)}/api-keys/${encodeURIComponent(keyId)}`,
      { method: 'PATCH', body: JSON.stringify({ name }) }
    );
  }

  /** POST /v1/media/{id}/api-keys/{keyId}/rotate — régénère le secret d'une clé. */
  public async rotateMediaApiKey(mediaId: string, keyId: string) {
    return this.request<StudioMediaApiKeyCreated>(
      `/v1/media/${encodeURIComponent(mediaId)}/api-keys/${encodeURIComponent(keyId)}/rotate`,
      { method: 'POST' }
    );
  }

  /** DELETE /v1/media/{id}/api-keys/{keyId} — révoque une clé API. */
  public async revokeMediaApiKey(mediaId: string, keyId: string) {
    return this.request<{ success: boolean }>(
      `/v1/media/${encodeURIComponent(mediaId)}/api-keys/${encodeURIComponent(keyId)}`,
      { method: 'DELETE' }
    );
  }

  // ─── Livres (EPUB personnels) ─────────────────────────────────
  /** GET /v1/me/ebooks — bibliothèque EPUB personnelle. */
  public async listEbooks(params?: { limit?: number; offset?: number }) {
    const query = new URLSearchParams();
    if (params?.limit) query.set('limit', params.limit.toString());
    if (params?.offset) query.set('offset', params.offset.toString());
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<{ items: StudioEbookSummary[] }>(`/v1/me/ebooks${qs}`);
  }

  /** GET /v1/me/ebooks/{id} — détail + chapitres HTML. */
  public async getEbook(ebookId: string) {
    return this.request<StudioEbookDetail>(`/v1/me/ebooks/${encodeURIComponent(ebookId)}`);
  }

  /** GET /v1/me/ebooks/{id}/offline-pack — livre prêt à emporter (Plus). */
  public async getEbookOfflinePack(ebookId: string) {
    return this.request<{ version: number; generatedAt: string; book: StudioEbookDetail }>(
      `/v1/me/ebooks/${encodeURIComponent(ebookId)}/offline-pack`
    );
  }

  /** DELETE /v1/me/ebooks/{id} — supprime un livre personnel. */
  public async deleteEbook(ebookId: string) {
    return this.request<{ deleted: boolean }>(`/v1/me/ebooks/${encodeURIComponent(ebookId)}`, {
      method: 'DELETE',
    });
  }

  // ─── Notifications push ─────────────────────────────────────
  /** POST /v1/me/push-tokens — enregistre un jeton push Expo du compte. */
  public async registerPushToken(token: string, platform: 'ios' | 'android' | 'web') {
    return this.request<{ success: boolean }>('/v1/me/push-tokens', {
      method: 'POST',
      body: JSON.stringify({ token, platform }),
    });
  }

  /** DELETE /v1/me/push-tokens — retire le jeton de l'appareil. */
  public async unregisterPushToken(token: string) {
    return this.request<{ success: boolean }>('/v1/me/push-tokens', {
      method: 'DELETE',
      body: JSON.stringify({ token }),
    });
  }

  // ─── Messagerie directe (DMs) ───────────────────────────────────
  /**
   * POST /v1/conversations — crée (ou récupère) la conversation directe
   * avec un participant. Déterministe : une seule conversation par paire.
   */
  public async createConversation(participantId: string) {
    return this.request<Conversation>('/v1/conversations', {
      method: 'POST',
      body: JSON.stringify({ participantId }),
    });
  }

  /** GET /v1/conversations — conversations de l'utilisateur (tri activité). */
  public async getConversations(params?: { limit?: number }) {
    const query = new URLSearchParams();
    if (params?.limit) query.set('limit', params.limit.toString());
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<{ conversations: Conversation[] }>(`/v1/conversations${qs}`);
  }

  /** GET /v1/conversations/unread-count — badge non-lus du tab Messages. */
  public async getUnreadConversationCount() {
    return this.request<{ count: number }>('/v1/conversations/unread-count');
  }

  /** GET /v1/conversations/{id} — détail d'une conversation. */
  public async getConversation(conversationId: string) {
    return this.request<Conversation>(`/v1/conversations/${encodeURIComponent(conversationId)}`);
  }

  /**
   * GET /v1/conversations/{id}/messages — messages ascendants, pagination
   * arrière : `before` = createdAt du message le plus ancien de la page
   * courante (RFC3339, exclusif) ; omettre pour la page la plus récente.
   */
  public async getConversationMessages(
    conversationId: string,
    params?: { before?: string; limit?: number }
  ) {
    const query = new URLSearchParams();
    if (params?.before) query.set('before', params.before);
    if (params?.limit) query.set('limit', params.limit.toString());
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<MessagePage>(
      `/v1/conversations/${encodeURIComponent(conversationId)}/messages${qs}`
    );
  }

  /** POST /v1/conversations/{id}/messages — envoie un message (pièce jointe optionnelle). */
  public async sendMessage(conversationId: string, content: string, attachmentUrl?: string) {
    const body: { content: string; attachmentUrl?: string } = { content };
    if (attachmentUrl) body.attachmentUrl = attachmentUrl;
    return this.request<DirectMessage>(
      `/v1/conversations/${encodeURIComponent(conversationId)}/messages`,
      { method: 'POST', body: JSON.stringify(body) }
    );
  }

  /** POST /v1/conversations/{id}/read — marque tous les messages comme lus. */
  public async markConversationRead(conversationId: string) {
    return this.request<{ success: boolean }>(
      `/v1/conversations/${encodeURIComponent(conversationId)}/read`,
      { method: 'POST' }
    );
  }

  // ─── Médias, modération, catégories, newsletters, recours ─────
  /** DELETE /v1/media-assets/{id} — supprime un média personnel. */
  public async deleteMediaAsset(assetId: string) {
    return this.request<{ success: boolean }>(`/v1/media-assets/${encodeURIComponent(assetId)}`, {
      method: 'DELETE',
    });
  }

  /** Masque (POST) ou restaure (DELETE) un commentaire d'article (auteur/modérateur). */
  public async hideArticleComment(commentId: string, hidden: boolean) {
    const path = `/v1/articles/comments/${encodeURIComponent(commentId)}/hide`;
    return this.request<{ success: boolean; hidden: boolean }>(path, {
      method: hidden ? 'POST' : 'DELETE',
    });
  }

  /** GET /v1/media/workspaces — profil personnel + médias de l'utilisateur. */
  public async getMediaWorkspaces() {
    return this.request<{ personal: StudioMediaWorkspace; medias: StudioMediaWorkspace[] }>(
      '/v1/media/workspaces'
    );
  }

  /** POST /v1/categories — crée une catégorie de publication. */
  public async createCategory(input: {
    publisherId: string;
    name: string;
    slug?: string;
    description?: string;
    parentId?: string;
  }) {
    return this.request<StudioCategory>('/v1/categories', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  /** PATCH /v1/categories/{id} — modifie une catégorie. */
  public async updateCategory(
    categoryId: string,
    input: {
      publisherId?: string;
      name?: string;
      slug?: string;
      description?: string;
      parentId?: string;
    }
  ) {
    return this.request<StudioCategory>(`/v1/categories/${encodeURIComponent(categoryId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  /** DELETE /v1/categories/{id} — supprime une catégorie non par défaut. */
  public async deleteCategory(categoryId: string) {
    return this.request<{ success: boolean }>(`/v1/categories/${encodeURIComponent(categoryId)}`, {
      method: 'DELETE',
    });
  }

  /** GET /v1/newsletters/articles?publisherId= — articles publiés rattachables. */
  public async getNewsletterArticles(publisherId: string) {
    const query = new URLSearchParams({ publisherId });
    return this.request<{ items: StudioNewsletterArticle[] }>(
      `/v1/newsletters/articles?${query.toString()}`
    );
  }

  /** POST /v1/newsletters — crée un brouillon de newsletter. */
  public async createNewsletter(input: {
    publisherId: string;
    subject: string;
    previewText?: string;
    html?: string;
    articleId?: string | null;
  }) {
    return this.request<StudioNewsletterIssue>('/v1/newsletters', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  /** POST /v1/newsletters/digest — génère un brouillon depuis les articles récents. */
  public async createNewsletterDigest(input: {
    publisherId: string;
    days?: number;
    limit?: number;
  }) {
    return this.request<StudioNewsletterIssue>('/v1/newsletters/digest', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  /** PATCH /v1/newsletters/{id} — modifie un brouillon. */
  public async updateNewsletter(
    newsletterId: string,
    input: {
      publisherId?: string;
      subject?: string;
      previewText?: string;
      html?: string;
      articleId?: string | null;
    }
  ) {
    return this.request<StudioNewsletterIssue>(
      `/v1/newsletters/${encodeURIComponent(newsletterId)}`,
      { method: 'PATCH', body: JSON.stringify(input) }
    );
  }

  /** DELETE /v1/newsletters/{id} — supprime un brouillon. */
  public async deleteNewsletter(newsletterId: string) {
    return this.request<{ success: boolean }>(
      `/v1/newsletters/${encodeURIComponent(newsletterId)}`,
      { method: 'DELETE' }
    );
  }

  /** POST /v1/newsletters/{id}/send — déclenche l'envoi. */
  public async sendNewsletter(newsletterId: string) {
    return this.request<{ success: boolean }>(
      `/v1/newsletters/${encodeURIComponent(newsletterId)}/send`,
      { method: 'POST' }
    );
  }

  /** POST /v1/newsletters/{id}/schedule — programme l'envoi d'un brouillon. */
  public async scheduleNewsletter(newsletterId: string, scheduledAt: string) {
    return this.request<StudioNewsletterIssue>(
      `/v1/newsletters/${encodeURIComponent(newsletterId)}/schedule`,
      { method: 'POST', body: JSON.stringify({ scheduledAt }) }
    );
  }

  /** DELETE /v1/newsletters/{id}/schedule — annule la programmation d'envoi. */
  public async cancelNewsletterSchedule(newsletterId: string) {
    return this.request<StudioNewsletterIssue>(
      `/v1/newsletters/${encodeURIComponent(newsletterId)}/schedule`,
      { method: 'DELETE' }
    );
  }

  /** GET /v1/appeals — mes dossiers de recours de modération. */
  public async getAppeals(params?: { limit?: number; offset?: number }) {
    const query = new URLSearchParams();
    if (params?.limit) query.set('limit', params.limit.toString());
    if (params?.offset) query.set('offset', params.offset.toString());
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<{ items: StudioAppeal[]; total: number }>(`/v1/appeals${qs}`);
  }

  /** GET /v1/appeals/{id} — détail d'un recours avec ses messages. */
  public async getAppeal(appealId: string) {
    return this.request<StudioAppeal>(`/v1/appeals/${encodeURIComponent(appealId)}`);
  }

  /** POST /v1/appeals — ouvre un recours pour son propre compte. */
  public async openAppeal(input: { subjectType: string; subjectId: string; message: string }) {
    return this.request<StudioAppeal>('/v1/appeals', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  /** POST /v1/appeals/{id}/messages — ajoute un message à son recours. */
  public async addAppealMessage(appealId: string, body: string) {
    return this.request<StudioAppeal>(`/v1/appeals/${encodeURIComponent(appealId)}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    });
  }

  /** PATCH /v1/me/ebooks/{id}/progress — synchronise la progression de lecture. */
  public async updateEbookProgress(
    ebookId: string,
    input: { chapter: number; pct: number; paragraph?: number }
  ) {
    return this.request<{ success: boolean }>(
      `/v1/me/ebooks/${encodeURIComponent(ebookId)}/progress`,
      { method: 'PATCH', body: JSON.stringify({ paragraph: 0, ...input }) }
    );
  }

  /** POST /v1/me/ebooks — import multipart d'un EPUB personnel (20 Mo max). */
  public async uploadEbook(file: {
    uri: string;
    name: string;
    mimeType: string;
    blob?: Blob;
  }): Promise<ApiResult<StudioEbookSummary>> {
    try {
      const form = new FormData();
      if (file.blob) {
        form.append('file', file.blob, file.name || 'book.epub');
      } else {
        form.append('file', {
          uri: file.uri,
          name: file.name || 'book.epub',
          type: file.mimeType || 'application/epub+zip',
        } as unknown as Blob);
      }
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (this.getAuthToken) {
        const token = await this.getAuthToken();
        if (token) headers.Authorization = `Bearer ${token}`;
      }
      const response = await fetch(`${this.baseUrl}/v1/me/ebooks`, {
        method: 'POST',
        headers,
        body: form,
        signal: AbortSignal.timeout(Math.max(this.timeoutMs, 60_000)),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        return {
          ok: false,
          error: json.error || json.message || `HTTP ${response.status}: ${response.statusText}`,
          status: response.status,
        };
      }
      return {
        ok: true,
        data: (json.data !== undefined ? json.data : json) as StudioEbookSummary,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Upload impossible',
      };
    }
  }

  // ─── Analytics créateur détaillés ─────────────────────────────
  /** GET /v1/analytics/creator — statistiques agrégées de lecture créateur. */
  public async getCreatorAnalytics(
    publisherId: string,
    params?: { period?: AnalyticsPeriod; startAt?: number }
  ) {
    const query = new URLSearchParams({ publisherId });
    if (params?.period) query.set('period', params.period);
    if (params?.startAt !== undefined) query.set('startAt', params.startAt.toString());
    return this.request<CreatorReadingStats>(`/v1/analytics/creator?${query.toString()}`);
  }

  /** GET /v1/analytics/reading-sessions — statistiques détaillées d'un article. */
  public async getArticleReadingSessions(
    articleId: string,
    params?: { period?: AnalyticsPeriod; startAt?: number }
  ) {
    const query = new URLSearchParams({ articleId });
    if (params?.period) query.set('period', params.period);
    if (params?.startAt !== undefined) query.set('startAt', params.startAt.toString());
    return this.request<ArticleReadingStats>(`/v1/analytics/reading-sessions?${query.toString()}`);
  }

  /** GET /v1/analytics/top-content — contenus les plus performants d'une publication. */
  public async getAnalyticsTopContent(publisherId: string, params?: { limit?: number }) {
    const query = new URLSearchParams({ publisherId });
    if (params?.limit !== undefined) query.set('limit', params.limit.toString());
    return this.request<AnalyticsTopContentItem[]>(`/v1/analytics/top-content?${query.toString()}`);
  }

  /** GET /v1/analytics/audience — synthèse d'audience (total, actifs, premium). */
  public async getAnalyticsAudience(publisherId: string) {
    const query = new URLSearchParams({ publisherId });
    return this.request<AnalyticsAudienceSummary>(`/v1/analytics/audience?${query.toString()}`);
  }

  /** GET /v1/analytics/provenance — répartition des sources, domaines et référents. */
  public async getAnalyticsProvenance(
    publisherId: string,
    params?: { period?: AnalyticsPeriod; startAt?: number }
  ) {
    const query = new URLSearchParams({ publisherId });
    if (params?.period) query.set('period', params.period);
    if (params?.startAt !== undefined) query.set('startAt', params.startAt.toString());
    return this.request<AnalyticsProvenanceBreakdown>(
      `/v1/analytics/provenance?${query.toString()}`
    );
  }

  /** GET /v1/analytics/financial — MRR, ARR, volume brut et taux de conversion. */
  public async getAnalyticsFinancial(publisherId: string) {
    const query = new URLSearchParams({ publisherId });
    return this.request<AnalyticsFinancialMetrics>(`/v1/analytics/financial?${query.toString()}`);
  }

  // ─── Billing & abonnements lecteur ────────────────────────────
  /** GET /v1/me/billing — portefeuille, transactions et abonnements premium actifs. */
  public async getMyBilling() {
    return this.request<ReaderBillingData>('/v1/me/billing');
  }

  /** POST /v1/me/wallet/unlock — débloque un article via le portefeuille lecteur. */
  public async unlockArticleWithWallet(creatorId: string) {
    return this.request<{ success: boolean }>('/v1/me/wallet/unlock', {
      method: 'POST',
      body: JSON.stringify({ creatorId }),
    });
  }

  /** GET /v1/me/subscriptions — abonnements newsletters du lecteur connecté. */
  public async getMySubscriptions() {
    return this.request<{ subscriptions: ReaderSubscription[] }>('/v1/me/subscriptions');
  }

  /** GET /v1/me/subscriptions/status — état d'abonnement pour une publication. */
  public async getMySubscriptionStatus(publisherId: string) {
    const query = new URLSearchParams({ publisherId });
    return this.request<ReaderSubscriptionStatus>(
      `/v1/me/subscriptions/status?${query.toString()}`
    );
  }

  /** POST /v1/me/subscriptions — abonne le compte connecté à une publication. */
  public async subscribeMyAccount(email: string, publisherId: string) {
    return this.request<{ success: boolean; active: boolean }>('/v1/me/subscriptions', {
      method: 'POST',
      body: JSON.stringify({ email, publisherId }),
    });
  }

  /** PATCH /v1/me/subscriptions/{id} — met à jour receiveArticles / isActive. */
  public async updateMySubscription(subscriptionId: string, input: UpdateReaderSubscriptionInput) {
    return this.request<UpdateReaderSubscriptionResult>(
      `/v1/me/subscriptions/${encodeURIComponent(subscriptionId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          ...(input.receiveArticles !== undefined
            ? { receiveArticles: input.receiveArticles }
            : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        }),
      }
    );
  }

  /** DELETE /v1/me/subscriptions/{id} — désabonne le lecteur de la newsletter. */
  public async deleteMySubscription(subscriptionId: string) {
    return this.request<{ success: boolean }>(
      `/v1/me/subscriptions/${encodeURIComponent(subscriptionId)}`,
      { method: 'DELETE' }
    );
  }

  // ─── Support ──────────────────────────────────────────────────
  /** GET /v1/support/tickets — mes dossiers de support paginés. */
  public async getSupportTickets(params?: { limit?: number; offset?: number }) {
    const query = new URLSearchParams();
    if (params?.limit !== undefined) query.set('limit', params.limit.toString());
    if (params?.offset !== undefined) query.set('offset', params.offset.toString());
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<{ items: SupportTicket[]; total: number }>(`/v1/support/tickets${qs}`);
  }

  /** POST /v1/support/tickets — ouvre un nouveau dossier de support. */
  public async openSupportTicket(input: OpenSupportTicketInput) {
    return this.request<SupportTicket>('/v1/support/tickets', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  /** GET /v1/support/tickets/{id} — détail d'un dossier avec ses messages. */
  public async getSupportTicket(ticketId: string) {
    return this.request<SupportTicket>(`/v1/support/tickets/${encodeURIComponent(ticketId)}`);
  }

  /** POST /v1/support/tickets/{id}/messages — ajoute un message à son dossier. */
  public async addSupportTicketMessage(ticketId: string, body: string) {
    return this.request<SupportTicket>(
      `/v1/support/tickets/${encodeURIComponent(ticketId)}/messages`,
      { method: 'POST', body: JSON.stringify({ body }) }
    );
  }

  /** GET /v1/support/articles — articles publiés du centre d'aide. */
  public async getSupportArticles() {
    return this.request<{ items: SupportArticle[] }>('/v1/support/articles');
  }

  // ─── Collaborations ───────────────────────────────────────────
  /** GET /v1/collaborations/ — demandes de collaboration reçues et envoyées. */
  public async getCollaborations() {
    return this.request<CollaborationListResponse>('/v1/collaborations/');
  }

  /** POST /v1/collaborations/{requestId}/respond — accepter ou refuser une demande. */
  public async respondCollaboration(
    requestId: string,
    input: { accept: boolean; showOnPublicProfile?: boolean }
  ) {
    return this.request<{ success: boolean }>(
      `/v1/collaborations/${encodeURIComponent(requestId)}/respond`,
      {
        method: 'POST',
        body: JSON.stringify({
          accept: input.accept,
          showOnPublicProfile: Boolean(input.showOnPublicProfile),
        }),
      }
    );
  }

  /** GET /v1/collaborations/links/{token} — aperçu d'un lien d'invitation d'article. */
  public async getCollaborationLinkPreview(token: string) {
    return this.request<CollaborationLinkPreview>(
      `/v1/collaborations/links/${encodeURIComponent(token)}`
    );
  }

  /** POST /v1/collaborations/links/{token}/join — rejoindre un article via un lien. */
  public async joinCollaborationLink(token: string) {
    return this.request<JoinCollaborationResult>(
      `/v1/collaborations/links/${encodeURIComponent(token)}/join`,
      { method: 'POST', body: '{}' }
    );
  }

  /** POST /v1/collaborations/invite-by-username — invite un co-auteur par @handle. */
  public async inviteArticleCollaboratorByUsername(articleId: string, username: string) {
    return this.request<{ success: boolean; request: CollaborationRequest }>(
      '/v1/collaborations/invite-by-username',
      {
        method: 'POST',
        body: JSON.stringify({ articleId, username }),
      }
    );
  }

  /** DELETE /v1/collaborations/{articleId}/contributors/{contributorId} — retire un contributeur. */
  public async removeArticleCollaborator(articleId: string, contributorId: string) {
    return this.request<{ success: boolean }>(
      `/v1/collaborations/${encodeURIComponent(articleId)}/contributors/${encodeURIComponent(contributorId)}`,
      { method: 'DELETE' }
    );
  }

  /** POST /v1/collaborations/{articleId}/withdraw — retire son propre consentement. */
  public async withdrawArticleCollaboration(articleId: string) {
    return this.request<{ success: boolean }>(
      `/v1/collaborations/${encodeURIComponent(articleId)}/withdraw`,
      { method: 'POST', body: '{}' }
    );
  }

  /** POST /v1/collaborations/links — crée un lien d'invitation (défaut Go : 24 h, 1 usage). */
  public async createCollaborationLink(input: CreateCollaborationLinkInput) {
    return this.request<{ success: boolean; link: ArticleCollaborationLink }>(
      '/v1/collaborations/links',
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
  }

  /** GET /v1/collaborations/links/article/{articleId} — liens d'invitation d'un article. */
  public async listArticleCollaborationLinks(articleId: string) {
    return this.request<{ links: ArticleCollaborationLink[] }>(
      `/v1/collaborations/links/article/${encodeURIComponent(articleId)}`
    );
  }

  /** POST /v1/collaborations/links/{linkId}/revoke — révoque un lien d'invitation. */
  public async revokeCollaborationLink(linkId: string) {
    return this.request<{ success: boolean }>(
      `/v1/collaborations/links/${encodeURIComponent(linkId)}/revoke`,
      { method: 'POST', body: '{}' }
    );
  }

  // ─── Outils Studio Vague 5 & Onboarding ───────────────────────
  /** GET /v1/articles/health — diagnostic éditorial et SEO des articles. */
  public async getArticlesHealth(publisherId: string, workspaceType?: 'PERSONAL' | 'MEDIA') {
    const query = new URLSearchParams({ publisherId });
    if (workspaceType) query.set('workspaceType', workspaceType);
    return this.request<StudioArticle[]>(`/v1/articles/health?${query.toString()}`);
  }

  /**
   * POST /v1/creator/books/compile — compile jusqu'à 80 articles en un fichier
   * EPUB (`application/epub+zip`).
   */
  public async compileBook(input: CompileBookInput): Promise<ApiResult<CompiledBookResult>> {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/epub+zip, application/json',
      };
      if (this.getAuthToken) {
        const token = await this.getAuthToken();
        if (token) headers['Authorization'] = `Bearer ${token}`;
      }
      const response = await fetch(`${this.baseUrl}/v1/creator/books/compile`, {
        method: 'POST',
        headers,
        body: JSON.stringify(input),
        signal: AbortSignal.timeout(Math.max(this.timeoutMs, 60_000)),
      });
      if (!response.ok) {
        const json = await response.json().catch(() => ({}));
        const code = typeof json.code === 'string' && json.code.length > 0 ? json.code : undefined;
        const retryAfterSeconds = parseRetryAfterSeconds(response.headers);
        const requestId = parseRequestId(response.headers);
        return {
          ok: false,
          error: json.error || json.message || `HTTP ${response.status}: ${response.statusText}`,
          status: response.status,
          ...(code ? { code } : {}),
          ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
          ...(requestId ? { requestId } : {}),
        };
      }
      const disposition =
        response.headers?.get?.('Content-Disposition') ??
        response.headers?.get?.('content-disposition') ??
        '';
      const match = /filename="?([^";]+)"?/i.exec(disposition);
      const filename = match?.[1]?.trim() || 'livre.epub';
      const contentType =
        response.headers?.get?.('Content-Type') ??
        response.headers?.get?.('content-type') ??
        'application/epub+zip';
      const data = await response.arrayBuffer();
      return { ok: true, data: { data, contentType, filename } };
    } catch (err: unknown) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Compilation impossible',
      };
    }
  }

  /** POST /v1/ai/translate — traduit un texte créateur (12 000 caractères max). */
  public async translateText(input: TranslateTextInput) {
    return this.request<TranslateTextResult>('/v1/ai/translate', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  /** GET /v1/settings/api-keys — liste les clés API personnelles du compte. */
  public async listApiKeys() {
    return this.request<{ keys: PersonalApiKey[] }>('/v1/settings/api-keys');
  }

  /** POST /v1/settings/api-keys — génère une clé API personnelle. */
  public async createApiKey(input: { name: string; scopes?: string[] }) {
    return this.request<{ apiKey: string }>('/v1/settings/api-keys', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  /** POST /v1/settings/api-keys/{id}/rotate — régénère le secret d'une clé API. */
  public async rotateApiKey(keyId: string) {
    return this.request<{ apiKey: string }>(
      `/v1/settings/api-keys/${encodeURIComponent(keyId)}/rotate`,
      { method: 'POST', body: '{}' }
    );
  }

  /** DELETE /v1/settings/api-keys/{id} — révoque une clé API personnelle. */
  public async revokeApiKey(keyId: string) {
    return this.request<{ success: boolean }>(
      `/v1/settings/api-keys/${encodeURIComponent(keyId)}`,
      { method: 'DELETE' }
    );
  }

  /** GET /v1/webhooks?publisherId= — liste les webhooks d'une publication. */
  public async listWebhooks(publisherId: string) {
    const query = new URLSearchParams({ publisherId });
    return this.request<StudioWebhook[]>(`/v1/webhooks?${query.toString()}`);
  }

  /** POST /v1/webhooks — crée un webhook (secret retourné une seule fois). */
  public async createWebhook(input: CreateWebhookInput) {
    return this.request<{ webhook: StudioWebhook; secret: string }>('/v1/webhooks', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  /** DELETE /v1/webhooks/{id}?publisherId= — supprime un webhook. */
  public async deleteWebhook(webhookId: string, publisherId: string) {
    const query = new URLSearchParams({ publisherId });
    return this.request<{ success: boolean }>(
      `/v1/webhooks/${encodeURIComponent(webhookId)}?${query.toString()}`,
      { method: 'DELETE' }
    );
  }

  /** POST /v1/webhooks/{id}/toggle?publisherId= — active/désactive un webhook. */
  public async toggleWebhook(webhookId: string, publisherId: string) {
    const query = new URLSearchParams({ publisherId });
    return this.request<{ success: boolean; active: boolean }>(
      `/v1/webhooks/${encodeURIComponent(webhookId)}/toggle?${query.toString()}`,
      { method: 'POST', body: '{}' }
    );
  }

  /** POST /v1/webhooks/{id}/test?publisherId= — envoie un événement de test. */
  public async testWebhook(webhookId: string, publisherId: string) {
    const query = new URLSearchParams({ publisherId });
    return this.request<WebhookTestResult>(
      `/v1/webhooks/${encodeURIComponent(webhookId)}/test?${query.toString()}`,
      { method: 'POST', body: '{}' }
    );
  }

  /** GET /v1/webhooks/{id}/deliveries?publisherId= — logs de livraison détaillés. */
  public async listWebhookDeliveries(
    webhookId: string,
    publisherId: string,
    params?: { limit?: number }
  ) {
    const query = new URLSearchParams({ publisherId });
    if (params?.limit !== undefined) query.set('limit', params.limit.toString());
    return this.request<StudioWebhookDelivery[]>(
      `/v1/webhooks/${encodeURIComponent(webhookId)}/deliveries?${query.toString()}`
    );
  }

  /** GET /v1/oauth/clients — applications OAuth du compte (ou d'un média). */
  public async listOAuthClients(publisherId?: string) {
    const qs = publisherId ? `?publisherId=${encodeURIComponent(publisherId)}` : '';
    return this.request<{ clients: StudioOAuthClient[] }>(`/v1/oauth/clients${qs}`);
  }

  /** POST /v1/oauth/clients — crée une application OAuth. */
  public async createOAuthClient(input: CreateOAuthClientInput) {
    return this.request<CreateOAuthClientResult>('/v1/oauth/clients', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  /** POST /v1/oauth/clients/{id}/rotate-secret — régénère le secret client OAuth. */
  public async rotateOAuthClientSecret(clientId: string) {
    return this.request<{ clientSecret: string }>(
      `/v1/oauth/clients/${encodeURIComponent(clientId)}/rotate-secret`,
      { method: 'POST', body: '{}' }
    );
  }

  /** DELETE /v1/oauth/clients/{id} — révoque une application OAuth. */
  public async revokeOAuthClient(clientId: string) {
    return this.request<{ success: boolean }>(`/v1/oauth/clients/${encodeURIComponent(clientId)}`, {
      method: 'DELETE',
    });
  }

  /** POST /v1/import/publishers/{publisherId}/subscribers — soumet un CSV en quarantaine. */
  public async submitSubscriberImport(publisherId: string, input: SubscriberImportInput) {
    return this.request<SubscriberImportBatch>(
      `/v1/import/publishers/${encodeURIComponent(publisherId)}/subscribers`,
      {
        method: 'POST',
        body: JSON.stringify({ ...input, publisherId }),
      }
    );
  }

  /** GET /v1/import/subscribers — liste mes lots d'import d'abonnés. */
  public async listSubscriberImports() {
    return this.request<{ batches: SubscriberImportBatch[] }>('/v1/import/subscribers');
  }

  /** GET /v1/import/subscribers/{id} — détail d'un lot d'import d'abonnés. */
  public async getSubscriberImport(batchId: string) {
    return this.request<SubscriberImportReview>(
      `/v1/import/subscribers/${encodeURIComponent(batchId)}`
    );
  }

  /** GET /v1/me/ebook-notes — toutes mes notes d'ebooks, filtrables par `q`. */
  public async listAllEbookNotes(params?: { q?: string }) {
    const query = new URLSearchParams();
    if (params?.q && params.q.trim()) query.set('q', params.q.trim());
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<{ items: StudioEbookNoteRef[]; total: number; truncated: boolean }>(
      `/v1/me/ebook-notes${qs}`
    );
  }

  /** GET /v1/me/ebooks/{id}/notes — mes notes sur un livre précis. */
  public async listEbookNotes(ebookId: string) {
    return this.request<{ items: StudioEbookNote[] }>(
      `/v1/me/ebooks/${encodeURIComponent(ebookId)}/notes`
    );
  }

  /** POST /v1/me/ebooks/{id}/notes — ajoute une note de lecture à un livre. */
  public async addEbookNote(ebookId: string, input: AddEbookNoteInput) {
    return this.request<StudioEbookNote>(`/v1/me/ebooks/${encodeURIComponent(ebookId)}/notes`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  /** PATCH /v1/me/ebooks/{id}/notes/{noteId} — met à jour le texte d'une note. */
  public async updateEbookNote(ebookId: string, noteId: string, note: string) {
    return this.request<StudioEbookNote>(
      `/v1/me/ebooks/${encodeURIComponent(ebookId)}/notes/${encodeURIComponent(noteId)}`,
      { method: 'PATCH', body: JSON.stringify({ note }) }
    );
  }

  /** DELETE /v1/me/ebooks/{id}/notes/{noteId} — supprime une note de livre. */
  public async deleteEbookNote(ebookId: string, noteId: string) {
    return this.request<{ deleted: boolean }>(
      `/v1/me/ebooks/${encodeURIComponent(ebookId)}/notes/${encodeURIComponent(noteId)}`,
      { method: 'DELETE' }
    );
  }

  /** GET /v1/home/onboarding — catégories et créateurs suggérés pour l'onboarding. */
  public async getOnboardingData() {
    return this.request<OnboardingData>('/v1/home/onboarding');
  }

  /** POST /v1/me/onboarding-complete — finalise l'onboarding du lecteur. */
  public async completeOnboarding(input: OnboardingCompleteInput) {
    return this.request<{ success: boolean }>('/v1/me/onboarding-complete', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }
}

export function createQoeApiClient(config?: QoeApiClientConfig) {
  return new QoeApiClient(config);
}
