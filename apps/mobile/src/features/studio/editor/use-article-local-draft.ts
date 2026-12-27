import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import {
  articleDraftFormsEqual,
  emptyArticleDraftForm,
  hasMeaningfulArticleDraftContent,
  shouldRestoreArticleDraft,
  type ArticleDraftForm,
} from '@/features/studio/article-draft';
import {
  loadArticleLocalDraft,
  removeArticleLocalDraft,
  saveArticleLocalDraft,
} from '@/features/studio/article-draft-storage';
import type { StudioArticle } from '@qoe/sdk/mobile';

import { formFromArticle, metaFromArticle, type ArticleMeta } from './article-editor-helpers';

export type LocalDraftStatus = 'idle' | 'saving' | 'saved' | 'error';

type UseArticleLocalDraftParams = {
  publisherId: string | null;
  articleId?: string;
  draftKey: string | null;
  hydratedKey: string | null;
  isNew: boolean;
  article: StudioArticle | undefined;
  form: ArticleDraftForm;
  setHydratedKey: (key: string | null) => void;
  applyFormToFields: (next: ArticleDraftForm) => void;
  setMeta: (next: ArticleMeta) => void;
};

/**
 * Gère l'hydratation (serveur vs brouillon local), l'autosave debouncé
 * (500 ms) et le flush sur changement d'AppState / démontage.
 */
export function useArticleLocalDraft({
  publisherId,
  articleId,
  draftKey,
  hydratedKey,
  isNew,
  article,
  form,
  setHydratedKey,
  applyFormToFields,
  setMeta,
}: UseArticleLocalDraftParams) {
  const [localDraftRestored, setLocalDraftRestored] = useState(false);
  const [localDraftStatus, setLocalDraftStatus] = useState<LocalDraftStatus>('idle');

  const serverUpdatedAtRef = useRef<string | null>(null);
  const suppressAutoSaveFormRef = useRef<ArticleDraftForm | null>(null);
  const pendingDraftRef = useRef<{
    publisherId: string;
    articleId: string | null;
    form: ArticleDraftForm;
    serverUpdatedAt: string | null;
  } | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushDraftRef = useRef<() => void>(() => {});
  const mountedRef = useRef(true);

  const cancelPendingLocalDraft = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    pendingDraftRef.current = null;
  }, []);

  const flushPendingLocalDraft = useCallback(async () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const pending = pendingDraftRef.current;
    pendingDraftRef.current = null;
    if (!pending) return null;
    try {
      const saved = await saveArticleLocalDraft(pending);
      if (saved && mountedRef.current) {
        setLocalDraftStatus('saved');
      }
      return saved;
    } catch {
      if (mountedRef.current) setLocalDraftStatus('error');
      return null;
    }
  }, []);

  const clearLocalDraftAfterServerSuccess = useCallback(() => {
    cancelPendingLocalDraft();
    if (publisherId) {
      void removeArticleLocalDraft(publisherId, articleId ?? null);
    }
    if (mountedRef.current) {
      setLocalDraftRestored(false);
      setLocalDraftStatus('idle');
    }
  }, [articleId, cancelPendingLocalDraft, publisherId]);

  const saveLocalDraftNow = useCallback(
    async (snapshot: ArticleDraftForm) => {
      if (!publisherId || !draftKey) return;
      cancelPendingLocalDraft();
      if (!hasMeaningfulArticleDraftContent(snapshot)) return;
      try {
        await saveArticleLocalDraft({
          publisherId,
          articleId: articleId ?? null,
          form: snapshot,
          serverUpdatedAt: serverUpdatedAtRef.current,
        });
        if (mountedRef.current) setLocalDraftStatus('saved');
      } catch {
        if (mountedRef.current) setLocalDraftStatus('error');
      }
    },
    [articleId, cancelPendingLocalDraft, draftKey, publisherId]
  );

  useEffect(() => {
    flushDraftRef.current = () => {
      void flushPendingLocalDraft();
    };
  }, [flushPendingLocalDraft]);

  useEffect(() => {
    mountedRef.current = true;
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') flushDraftRef.current();
    });
    return () => {
      sub.remove();
      mountedRef.current = false;
      flushDraftRef.current();
    };
  }, []);

  // Hydratation initiale serveur vs brouillon local
  useEffect(() => {
    if (!publisherId || !draftKey) return;
    if (!isNew && !article) return;
    if (hydratedKey === draftKey) {
      if (article) setMeta(metaFromArticle(article));
      return;
    }
    let cancelled = false;
    const normalizedArticleId = articleId ?? null;
    const serverForm = article ? formFromArticle(article) : emptyArticleDraftForm();
    const serverUpdatedAt = article?.updatedAt ?? null;
    void (async () => {
      const localDraft = await loadArticleLocalDraft(publisherId, normalizedArticleId);
      if (cancelled) return;
      const restore = Boolean(
        localDraft &&
        shouldRestoreArticleDraft(localDraft, {
          form: serverForm,
          updatedAt: serverUpdatedAt,
        })
      );
      cancelPendingLocalDraft();
      if (restore && localDraft) {
        suppressAutoSaveFormRef.current = localDraft.form;
        applyFormToFields(localDraft.form);
        serverUpdatedAtRef.current = localDraft.serverUpdatedAt ?? serverUpdatedAt;
        setLocalDraftRestored(true);
        setLocalDraftStatus('saved');
      } else {
        suppressAutoSaveFormRef.current = serverForm;
        applyFormToFields(serverForm);
        serverUpdatedAtRef.current = serverUpdatedAt;
        setLocalDraftRestored(false);
        setLocalDraftStatus('idle');
        if (localDraft) void removeArticleLocalDraft(publisherId, normalizedArticleId);
      }
      if (article) setMeta(metaFromArticle(article));
      setHydratedKey(draftKey);
    })();
    return () => {
      cancelled = true;
    };
  }, [
    publisherId,
    articleId,
    draftKey,
    isNew,
    article,
    hydratedKey,
    applyFormToFields,
    cancelPendingLocalDraft,
    setHydratedKey,
    setMeta,
  ]);

  // Autosave debouncé à 500 ms
  useEffect(() => {
    if (!publisherId || !draftKey || hydratedKey !== draftKey) return;
    if (suppressAutoSaveFormRef.current) {
      const suppressedForm = suppressAutoSaveFormRef.current;
      suppressAutoSaveFormRef.current = null;
      if (articleDraftFormsEqual(form, suppressedForm)) return;
    }
    if (!hasMeaningfulArticleDraftContent(form)) {
      cancelPendingLocalDraft();
      setLocalDraftStatus((prev) => (prev === 'saving' ? 'idle' : prev));
      return;
    }
    pendingDraftRef.current = {
      publisherId,
      articleId: articleId ?? null,
      form,
      serverUpdatedAt: serverUpdatedAtRef.current,
    };
    setLocalDraftStatus('saving');
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      void flushPendingLocalDraft();
    }, 500);
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [
    publisherId,
    articleId,
    draftKey,
    hydratedKey,
    form,
    cancelPendingLocalDraft,
    flushPendingLocalDraft,
  ]);

  return {
    localDraftRestored,
    localDraftStatus,
    setLocalDraftRestored,
    setLocalDraftStatus,
    serverUpdatedAtRef,
    suppressAutoSaveFormRef,
    flushDraftRef,
    cancelPendingLocalDraft,
    clearLocalDraftAfterServerSuccess,
    saveLocalDraftNow,
  };
}
