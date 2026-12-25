// =====================================================================
// 💾 article-draft.ts — logique pure des brouillons locaux d'articles
// =====================================================================
// L'éditeur d'articles conserve la saisie complète sur l'appareil pour ne
// jamais la perdre (mise en arrière-plan, coupure réseau, fermeture d'écran).
// Ce module porte uniquement la logique testable sans React Native :
//   - clé de stockage par publication + article (ou « new ») ;
//   - validation/normalisation d'un enregistrement local ;
//   - comparaison avec le formulaire serveur ;
//   - décision de restauration (brouillon local plus récent que le serveur).
// La persistance AsyncStorage vit dans `article-draft-storage.ts`.
// =====================================================================

export const ARTICLE_DRAFT_STORAGE_PREFIX = 'qoe.studio.article.draft.v1';

export interface ArticleDraftForm {
  title: string;
  chapo: string;
  content: string;
  imageUrl: string | null;
  categoryId: string | null;
  isPremium: boolean;
  scheduleDate: string;
  scheduleTime: string;
}

export interface ArticleLocalDraft {
  version: 1;
  publisherId: string;
  articleId: string | null;
  form: ArticleDraftForm;
  /** Horodatage local (ms) de la dernière écriture du brouillon. */
  updatedAt: number;
  /** `updatedAt` serveur de l'article au moment où le brouillon local a été édité. */
  serverUpdatedAt: string | null;
}

export interface ArticleServerSnapshot {
  form: ArticleDraftForm;
  updatedAt?: string | null;
}

export function emptyArticleDraftForm(): ArticleDraftForm {
  return {
    title: '',
    chapo: '',
    content: '',
    imageUrl: null,
    categoryId: null,
    isPremium: false,
    scheduleDate: '',
    scheduleTime: '',
  };
}

export function normalizeArticleDraftArticleId(articleId?: string | null): string | null {
  if (typeof articleId !== 'string') return null;
  const trimmed = articleId.trim();
  return trimmed ? trimmed : null;
}

/** Clé stable : `qoe.studio.article.draft.v1:{publisherId}:{articleId|new}`. */
export function articleDraftKey(publisherId: string, articleId?: string | null): string {
  const normalizedArticleId = normalizeArticleDraftArticleId(articleId) ?? 'new';
  return `${ARTICLE_DRAFT_STORAGE_PREFIX}:${publisherId}:${normalizedArticleId}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function parseForm(value: unknown): ArticleDraftForm | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.title !== 'string' ||
    typeof value.chapo !== 'string' ||
    typeof value.content !== 'string' ||
    !isNullableString(value.imageUrl) ||
    !isNullableString(value.categoryId) ||
    typeof value.isPremium !== 'boolean' ||
    typeof value.scheduleDate !== 'string' ||
    typeof value.scheduleTime !== 'string'
  ) {
    return null;
  }
  return {
    title: value.title,
    chapo: value.chapo,
    content: value.content,
    imageUrl: value.imageUrl && value.imageUrl.trim() ? value.imageUrl : null,
    categoryId: value.categoryId && value.categoryId.trim() ? value.categoryId : null,
    isPremium: value.isPremium,
    scheduleDate: value.scheduleDate,
    scheduleTime: value.scheduleTime,
  };
}

/** Valide un enregistrement brut relu du stockage (retourne null si corrompu). */
export function validateArticleLocalDraft(value: unknown): ArticleLocalDraft | null {
  if (!isRecord(value)) return null;
  if (value.version !== 1) return null;
  if (typeof value.publisherId !== 'string' || !value.publisherId.trim()) return null;
  if (!isNullableString(value.articleId)) return null;
  if (typeof value.updatedAt !== 'number' || !Number.isFinite(value.updatedAt)) return null;
  if (value.updatedAt <= 0) return null;
  if (value.serverUpdatedAt !== undefined && !isNullableString(value.serverUpdatedAt)) return null;
  const form = parseForm(value.form);
  if (!form) return null;
  return {
    version: 1,
    publisherId: value.publisherId,
    articleId: normalizeArticleDraftArticleId(value.articleId),
    form,
    updatedAt: value.updatedAt,
    serverUpdatedAt:
      typeof value.serverUpdatedAt === 'string' && value.serverUpdatedAt.trim()
        ? value.serverUpdatedAt
        : null,
  };
}

/** Parse le JSON stocké ; toute entrée illisible/corrompue retourne null. */
export function parseStoredArticleDraft(raw: string | null): ArticleLocalDraft | null {
  if (!raw) return null;
  try {
    return validateArticleLocalDraft(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

/** Un formulaire vide ne doit jamais écraser un brouillon local existant. */
export function hasMeaningfulArticleDraftContent(form: ArticleDraftForm): boolean {
  return Boolean(
    form.title.trim() ||
    form.chapo.trim() ||
    form.content.trim() ||
    (form.imageUrl && form.imageUrl.trim()) ||
    (form.categoryId && form.categoryId.trim()) ||
    form.isPremium ||
    form.scheduleDate.trim() ||
    form.scheduleTime.trim()
  );
}

export function isArticleDraftFormEmpty(form: ArticleDraftForm): boolean {
  return !hasMeaningfulArticleDraftContent(form);
}

function normalizedNullable(value: string | null): string | null {
  if (!value) return null;
  return value.trim() ? value : null;
}

export function articleDraftFormsEqual(a: ArticleDraftForm, b: ArticleDraftForm): boolean {
  return (
    a.title === b.title &&
    a.chapo === b.chapo &&
    a.content === b.content &&
    normalizedNullable(a.imageUrl) === normalizedNullable(b.imageUrl) &&
    normalizedNullable(a.categoryId) === normalizedNullable(b.categoryId) &&
    a.isPremium === b.isPremium &&
    a.scheduleDate === b.scheduleDate &&
    a.scheduleTime === b.scheduleTime
  );
}

export function buildArticleLocalDraft(input: {
  publisherId: string;
  articleId?: string | null;
  form: ArticleDraftForm;
  serverUpdatedAt?: string | null;
  now?: number;
}): ArticleLocalDraft | null {
  if (!input.publisherId.trim()) return null;
  if (!hasMeaningfulArticleDraftContent(input.form)) return null;
  const record: ArticleLocalDraft = {
    version: 1,
    publisherId: input.publisherId,
    articleId: normalizeArticleDraftArticleId(input.articleId),
    form: {
      ...input.form,
      imageUrl: normalizedNullable(input.form.imageUrl),
      categoryId: normalizedNullable(input.form.categoryId),
    },
    updatedAt:
      typeof input.now === 'number' && Number.isFinite(input.now) && input.now > 0
        ? input.now
        : Date.now(),
    serverUpdatedAt:
      typeof input.serverUpdatedAt === 'string' && input.serverUpdatedAt.trim()
        ? input.serverUpdatedAt
        : null,
  };
  return record;
}

/**
 * Un brouillon local est périmé quand le serveur a été modifié après sa base
 * et que le brouillon local est plus ancien que cette sauvegarde serveur.
 * Si le serveur n'a pas bougé depuis la base du brouillon, le brouillon local
 * est plus récent que le serveur (même si l'horloge de l'appareil diverge).
 */
export function isArticleDraftStale(
  draft: ArticleLocalDraft,
  serverUpdatedAt?: string | null
): boolean {
  if (!serverUpdatedAt) return false;
  const serverMs = Date.parse(serverUpdatedAt);
  if (!Number.isFinite(serverMs)) return false;
  if (draft.serverUpdatedAt && draft.serverUpdatedAt === serverUpdatedAt) return false;
  return draft.updatedAt <= serverMs;
}

/** Faut-il restaurer le brouillon local à la place du formulaire serveur ? */
export function shouldRestoreArticleDraft(
  draft: ArticleLocalDraft | null | undefined,
  server: ArticleServerSnapshot | null
): boolean {
  if (!draft || !hasMeaningfulArticleDraftContent(draft.form)) return false;
  if (!server) return true;
  if (articleDraftFormsEqual(draft.form, server.form)) return false;
  if (isArticleDraftStale(draft, server.updatedAt ?? null)) return false;
  return true;
}
