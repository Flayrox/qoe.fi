// =====================================================================
// 💾 article-draft-storage.ts — persistance AsyncStorage des brouillons d'articles
// =====================================================================
// Enveloppe fine autour de `article-draft.ts`. Les erreurs de stockage sont
// remontées à l'appelant (l'éditeur affiche un état d'échec) sauf à la
// suppression, best-effort.
// =====================================================================

import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  articleDraftKey,
  buildArticleLocalDraft,
  parseStoredArticleDraft,
  type ArticleDraftForm,
  type ArticleLocalDraft,
} from './article-draft';

export async function loadArticleLocalDraft(
  publisherId: string,
  articleId?: string | null
): Promise<ArticleLocalDraft | null> {
  try {
    const raw = await AsyncStorage.getItem(articleDraftKey(publisherId, articleId));
    return parseStoredArticleDraft(raw);
  } catch {
    return null;
  }
}

/**
 * Écrit le brouillon local. Retourne null si le formulaire est vide (aucune
 * écriture : on n'écrase pas un brouillon existant avec un état vide).
 * Lève une erreur si AsyncStorage échoue.
 */
export async function saveArticleLocalDraft(input: {
  publisherId: string;
  articleId?: string | null;
  form: ArticleDraftForm;
  serverUpdatedAt?: string | null;
  now?: number;
}): Promise<ArticleLocalDraft | null> {
  const record = buildArticleLocalDraft(input);
  if (!record) return null;
  await AsyncStorage.setItem(
    articleDraftKey(record.publisherId, record.articleId),
    JSON.stringify(record)
  );
  return record;
}

export async function removeArticleLocalDraft(
  publisherId: string,
  articleId?: string | null
): Promise<void> {
  try {
    await AsyncStorage.removeItem(articleDraftKey(publisherId, articleId));
  } catch {
    // suppression best-effort : le prochain cycle de restauration réécrira l'état
  }
}
