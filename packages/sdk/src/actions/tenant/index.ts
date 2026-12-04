'use server';

// =====================================================================
// 🏠 actions/tenant — Server Actions des sites créateurs (blogs multi-tenant)
// =====================================================================
// Actions utilisées par les pages publiques des blogs (apps/web) et le
// widget tenant : inscription newsletter, follow créateur, bookmarks,
// surlignages/annotations, « citer un passage dans le feed », et
// déblocage d'article par wallet.
// 🔗 Proxy Go partiel (follow) ; le reste passe par les dépôts Prisma.
// ⚠️ Fichier serveur — non exposé au mobile.
// =====================================================================

import { safeAction } from '../utils/safe-action';
import { goFetch } from '../utils/go-client';
import { resolveArticleShareUrl } from '../../lib/shareUrl';
import type { HighlightDTO, AnnotationCommentDTO } from '../highlights';

export const subscribeToNewsletterAction = safeAction<
  { email: string; publisherId: string },
  { success: boolean; active?: boolean }
>(
  async ({ email, publisherId }) => {
    const cleanEmail = email.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      throw new Error('Veuillez saisir une adresse email valide.');
    }

    // 1-Clic authentifié (fiche 01 §2) : si l'utilisateur a une session
    // active et s'inscrit avec l'email de son compte, appel direct à
    // POST /v1/me/subscriptions pour activation immédiate (sans lien opt-in).
    try {
      const { createClient } = await import('@qoe/supabase/server');
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user?.email && user.email.toLowerCase() === cleanEmail) {
        const res = await goFetch<{ success: boolean; active?: boolean }>('/v1/me/subscriptions', {
          method: 'POST',
          body: { email: cleanEmail, publisherId },
        });
        return { success: true, active: res.active ?? true };
      }
    } catch {
      // Hors contexte web ou non connecté : repli sur parcours invité.
    }

    // Go-only : POST /v1/home/subscribe (idempotent, backend-of-record).
    // ⚠️ `goFetch` sérialise déjà `body` : lui passer une chaîne provoquerait un
    // double encodage JSON (le backend reçoit un string littéral → 400).
    await goFetch<{ success: boolean }>('/v1/home/subscribe', {
      method: 'POST',
      body: { email: cleanEmail, publisherId, locale: await detectLocale() },
    });
    return { success: true };
  },
  { requireAuth: false }
);

export interface ReaderSubscriptionItem {
  id: string;
  publisherId: string;
  email?: string | null;
  isActive: boolean;
  receiveArticles: boolean;
  createdAt?: string | null;
  subscribedAt?: string | null;
  unsubscribedAt?: string | null;
  publisher?: {
    id: string;
    name?: string | null;
    slug?: string | null;
    subdomain?: string | null;
    customDomain?: string | null;
    logoUrl?: string | null;
    type?: 'PERSONAL' | 'MEDIA' | string | null;
  } | null;
  publisherName?: string | null;
  publisherSlug?: string | null;
  publisherSubdomain?: string | null;
  publisherCustomDomain?: string | null;
  publisherLogoUrl?: string | null;
  publisherType?: 'PERSONAL' | 'MEDIA' | string | null;
}

export interface SubscriptionStatusResult {
  subscribed: boolean;
  receiveArticles: boolean;
  isActive: boolean;
  subscriptionId?: string | null;
}

export const listMySubscriptionsAction = safeAction<
  void,
  { subscriptions: ReaderSubscriptionItem[] }
>(
  async () => {
    const res = await goFetch<{ subscriptions?: ReaderSubscriptionItem[] }>('/v1/me/subscriptions');
    return { subscriptions: res.subscriptions ?? [] };
  },
  { requireAuth: true }
);

export const getMySubscriptionStatusAction = safeAction<string, SubscriptionStatusResult>(
  async (publisherId, user) => {
    const empty: SubscriptionStatusResult = {
      subscribed: false,
      receiveArticles: false,
      isActive: false,
      subscriptionId: null,
    };
    if (!user || !publisherId?.trim()) {
      return empty;
    }
    try {
      const res = await goFetch<Partial<SubscriptionStatusResult>>(
        `/v1/me/subscriptions/status?publisherId=${encodeURIComponent(publisherId.trim())}`
      );
      return {
        subscribed: Boolean(res?.subscribed),
        receiveArticles: Boolean(res?.receiveArticles),
        isActive: Boolean(res?.isActive),
        subscriptionId: res?.subscriptionId ?? null,
      };
    } catch {
      return empty;
    }
  },
  { requireAuth: false }
);

export const updateMySubscriptionAction = safeAction<
  { id: string; receiveArticles: boolean; isActive?: boolean },
  { success: boolean; receiveArticles: boolean; isActive: boolean }
>(
  async ({ id, receiveArticles, isActive }) => {
    const body: { receiveArticles: boolean; isActive?: boolean } = { receiveArticles };
    if (isActive !== undefined) {
      body.isActive = isActive;
    }
    const res = await goFetch<{
      success?: boolean;
      receiveArticles?: boolean;
      isActive?: boolean;
    }>(`/v1/me/subscriptions/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body,
    });
    return {
      success: res.success ?? true,
      receiveArticles: res.receiveArticles ?? receiveArticles,
      isActive: res.isActive ?? isActive ?? true,
    };
  },
  { requireAuth: true }
);

export const deleteMySubscriptionAction = safeAction<string, { success: boolean }>(
  async (id) => {
    const res = await goFetch<{ success?: boolean }>(
      `/v1/me/subscriptions/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
    return { success: res.success ?? true };
  },
  { requireAuth: true }
);

// detectLocale lit la locale courante côté serveur (cookie/header x-locale).
// Import dynamique + try/catch : l'action reste utilisable hors contexte de
// requête (scripts, tests) — défaut fr. Mêmes signaux que getLanguage
// (@qoe/i18n) ; le backend re-borne à fr/en.
async function detectLocale(): Promise<string> {
  try {
    const { cookies, headers } = await import('next/headers');
    const cookieLocale = (await cookies()).get('x-locale')?.value;
    if (cookieLocale === 'en' || cookieLocale === 'fr') return cookieLocale;
    const headerLocale = (await headers()).get('x-locale');
    if (headerLocale === 'en' || headerLocale === 'fr') return headerLocale;
  } catch {}
  return 'fr';
}

export const toggleFollowCreatorAction = safeAction<
  string,
  { followed: boolean; requested: boolean }
>(async (publisherId) => {
  const res = await goFetch<{ data: { following: boolean; requested?: boolean } }>(
    `/v1/users/${encodeURIComponent(publisherId)}/follow`,
    { method: 'POST' }
  );
  return { followed: res.data.following, requested: res.data.requested ?? false };
});

export const toggleBookmarkArticleAction = safeAction<string, { bookmarked: boolean }>(
  async (articleId) => {
    // Go-only : ToggleBookmark cible les articles (miroir Hono targetId).
    const res = await goFetch<{ bookmarked: boolean }>(
      `/v1/posts/${encodeURIComponent(articleId)}/bookmark`,
      { method: 'POST' }
    );
    return { bookmarked: res.bookmarked };
  }
);

export const createHighlightAction = safeAction<
  { articleId: string; text: string; note?: string; isPublic?: boolean },
  { highlight: HighlightDTO }
>(async (data) => {
  const { articleId, text, note, isPublic = true } = data;
  const highlight = await goFetch<HighlightDTO>(
    `/v1/articles/${encodeURIComponent(articleId)}/highlights`,
    { method: 'POST', body: { text, note: note || null, isPublic } }
  );
  return { highlight };
});

export const toggleHighlightPrivacyAction = safeAction<
  { highlightId: string; isPublic: boolean },
  { highlight: HighlightDTO }
>(async (data) => {
  const highlight = await goFetch<HighlightDTO>(
    `/v1/highlights/${encodeURIComponent(data.highlightId)}`,
    { method: 'PATCH', body: { isPublic: data.isPublic } }
  );
  return { highlight };
});

export const updateHighlightNoteAction = safeAction<
  { highlightId: string; note: string | null },
  { highlight: HighlightDTO }
>(async (data) => {
  const highlight = await goFetch<HighlightDTO>(
    `/v1/highlights/${encodeURIComponent(data.highlightId)}`,
    { method: 'PATCH', body: { note: data.note } }
  );
  return { highlight };
});

export const upvoteHighlightAction = safeAction<
  string,
  { upvotesCount: number; hasUpvoted: boolean }
>(async (highlightId) => {
  const res = await goFetch<{ upvoted: boolean; upvotesCount: number }>(
    `/v1/highlights/${encodeURIComponent(highlightId)}/upvote`,
    { method: 'POST' }
  );
  return { upvotesCount: res.upvotesCount ?? 0, hasUpvoted: res.upvoted ?? false };
});

export const deleteHighlightAction = safeAction<string, { success: boolean }>(
  async (highlightId) => {
    await goFetch(`/v1/highlights/${encodeURIComponent(highlightId)}`, { method: 'DELETE' });
    return { success: true };
  }
);

export const createAnnotationCommentAction = safeAction<
  { highlightId: string; content: string },
  { comment: AnnotationCommentDTO }
>(async (data) => {
  const comment = await goFetch<AnnotationCommentDTO>(
    `/v1/highlights/${encodeURIComponent(data.highlightId)}/comments`,
    { method: 'POST', body: { content: data.content } }
  );
  return { comment };
});

export interface QuotePassageInput {
  articleId: string;
  text: string;
  commentary?: string;
}

export type QuotePassageOutput = { post: Record<string, unknown> };

export const quotePassageToFeedAction = safeAction<QuotePassageInput, QuotePassageOutput>(
  async (data) => {
    const { articleId, text, commentary } = data;
    // Go-only : résolution de l'article via /v1/articles/by-id/{id}.
    const article = await goFetch<{
      id: string;
      title: string;
      slug: string;
      shortCode?: string | null;
      category?: { slug?: string | null; parentSlug?: string | null } | null;
      publisher: {
        subdomain: string | null;
        customDomain: string | null;
        name: string | null;
      } | null;
    }>(`/v1/articles/by-id/${encodeURIComponent(articleId)}`);
    if (!article) throw new Error('ARTICLE_NOT_FOUND');

    // Origine réelle + chemin canonique du tenant : `/{categorie}/{sous-categorie?}/{slug}`.
    // L'ancienne forme `/article/{slug}` (et `https://{customDomain}.qoe.fi`)
    // produisait un lien redirigé, ou carrément mort sur un domaine propre.
    const articleUrl = resolveArticleShareUrl(article.publisher, {
      slug: article.slug,
      shortCode: article.shortCode,
      category: article.category,
    });

    const quoteContent = commentary
      ? `« ${text} »\n\n${commentary}\n\n${articleUrl}`
      : `« ${text} »\n\n${articleUrl}`;

    const post = await goFetch<Record<string, unknown>>('/v1/posts', {
      method: 'POST',
      body: {
        content: quoteContent,
        quotedArticleId: articleId,
        quotedExcerpt: text,
      },
    });

    return { post: post as QuotePassageOutput['post'] };
  }
);

export interface CiteAnnotationInput {
  annotationId: string;
  commentary?: string;
}

export interface CiteAnnotationOutput {
  postId: string;
  /** Chemin relatif de la citation publiée (préfixé par l'origine Qoefi). */
  url: string;
}

/**
 * Publie une annotation comme citation sur Qoefi.
 *
 * C'est l'ANNOTATION qui est citée : le serveur recharge son texte, sa note,
 * son auteur et ses ancres canoniques, puis les copie dans le post. Le
 * client n'envoie que l'identifiant — jamais une identité ou un extrait
 * qu'il pourrait inventer — et le serveur refuse une annotation privée ou
 * un surlignage sans note.
 */
export const citeAnnotationAction = safeAction<CiteAnnotationInput, CiteAnnotationOutput>(
  async (data) => {
    const post = await goFetch<{
      id: string;
      author?: { username?: string | null } | null;
    }>('/v1/posts', {
      method: 'POST',
      body: {
        content: data.commentary?.trim() ?? '',
        quotedAnnotationId: data.annotationId,
      },
    });

    const handle = post.author?.username ?? null;
    return {
      postId: post.id,
      url: handle
        ? `/${encodeURIComponent(handle)}/thought/${encodeURIComponent(post.id)}`
        : '/home',
    };
  }
);

export const unlockArticleWithWalletAction = safeAction<
  { creatorId: string; costCents?: number },
  { success: boolean }
>(async ({ creatorId, costCents = 100 }) => {
  // Go-only : transaction wallet atomique côté backend (POST /v1/me/wallet/unlock).
  const res = await goFetch<{ success: boolean }>('/v1/me/wallet/unlock', {
    method: 'POST',
    body: { creatorId, costCents },
  });
  if (!res.success) {
    throw new Error('TRANSACTION_FAILED');
  }
  return { success: true };
});

export interface UserWalletDTO {
  id: string;
  email: string;
  name: string | null;
  role: string;
  walletBalanceCents: number;
}

export const getCurrentUserWalletAction = safeAction<void, UserWalletDTO>(async () => {
  // Go-only : GET /v1/me/billing (wallet + historique).
  const billing = await goFetch<{
    id: string;
    email: string;
    name: string | null;
    role: string;
    walletBalanceCents: number;
  }>('/v1/me/billing');
  return {
    id: billing.id,
    email: billing.email,
    name: billing.name,
    role: billing.role,
    walletBalanceCents: billing.walletBalanceCents,
  };
});
