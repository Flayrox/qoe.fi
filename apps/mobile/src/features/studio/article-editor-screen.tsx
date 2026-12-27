// =====================================================================
// ✍️ Éditeur d'article plein écran — Toile opaque & Markdown (v2)
// =====================================================================
// - En-tête unifié `CustomSubHeader` : retour · état autosave fixe
//   (`Brouillon · Enregistré`) · unique pilule `Continuer`.
// - Toile d'écriture 100 % opaque (`palette.background`) sans cartes ERP
//   ni accent indigo : Titre Newsreader · Chapô · Corps Markdown + mode
//   Aperçu basculable en 1 tap.
// - Barre Markdown collée au clavier (`NativeKeyboardStickyView`).
// - Sheet « Paramètres & Publication » (`NativeSheet`) : espace cible,
//   couverture 16:9, catégorie (`NativeFilterChip`), payant, programmation
//   via `NativeDateTimePicker` (zéro saisie `AAAA-MM-JJ` / `HH:MM`).
// - Endpoints Go inchangés : POST/PATCH /v1/articles, /schedule, /unpublish,
//   /discard-draft, DELETE /v1/articles/{id}.
// =====================================================================

import type { StudioArticle, StudioArticleInput } from '@qoe/sdk/mobile';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect, type Href } from 'expo-router';
import {
  Bold,
  Check,
  CloudOff,
  Heading2,
  ImagePlus,
  Italic,
  Link2,
  List,
  Quote,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Alert,
  AppState,
  Pressable,
  ScrollView,
  View,
  type TextInputSelectionChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  NATIVE_SPACING,
  NativeButton,
  NativeEmptyState,
  NativeErrorState,
  NativeInlineMessage,
  NativeKeyboardAvoidingView,
  NativeLoadingState,
  NativeSpinner,
  NativeText,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import {
  articleDraftFormsEqual,
  articleDraftKey,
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
import { ArticleEditorCanvas } from '@/features/studio/editor/article-editor-canvas';
import {
  dateFromScheduleStrings,
  formFromArticle,
  looksLikeNetworkError,
  metaFromArticle,
  pad2,
  slugifyTitle,
  type ArticleMeta,
} from '@/features/studio/editor/article-editor-helpers';
import { articleEditorStyles as styles } from '@/features/studio/editor/article-editor-styles';
import { MarkdownPreview } from '@/features/studio/editor/article-markdown-preview';
import {
  ArticleMarkdownToolbar,
  type ArticleToolbarItem,
} from '@/features/studio/editor/article-markdown-toolbar';
import { ArticlePublishSheet } from '@/features/studio/editor/article-publish-sheet';
import {
  insertMarkdown,
  type MarkdownFormatKind,
  type TextSelection,
} from '@/features/studio/markdown-insert';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { uploadImage } from '@/lib/upload';

export function ArticleEditorScreen({ articleId }: { articleId?: string }) {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const {
    me,
    publisherId,
    workspaces,
    selectedWorkspace,
    selectWorkspace,
    isCreator,
    isLoading: workspaceLoading,
    isError: workspaceError,
    refetch: refetchWorkspace,
  } = useStudioWorkspace();

  const isNew = !articleId;
  const draftKey = publisherId ? articleDraftKey(publisherId, articleId ?? null) : null;
  const [hydratedKey, setHydratedKey] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [chapo, setChapo] = useState('');
  const [content, setContent] = useState('');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [coverUrlInput, setCoverUrlInput] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [isPremium, setIsPremium] = useState(false);
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [scheduleDate, setScheduleDate] = useState('');
  const [scheduleTime, setScheduleTime] = useState('');
  const [meta, setMeta] = useState<ArticleMeta>({
    published: false,
    status: 'DRAFT',
    scheduledAt: null,
    hasUnpublishedChanges: false,
    slug: '',
    seoTitle: null,
  });

  const [previewMode, setPreviewMode] = useState(false);
  const [publishSheetOpen, setPublishSheetOpen] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingInlineImage, setUploadingInlineImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [unpublishing, setUnpublishing] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [localDraftRestored, setLocalDraftRestored] = useState(false);
  const [localDraftStatus, setLocalDraftStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>(
    'idle'
  );
  const busy = saving || scheduling || publishing || unpublishing || discarding || deleting;

  const selectionRef = useRef<TextSelection>({ start: 0, end: 0 });
  const [forcedSelection, setForcedSelection] = useState<TextSelection | undefined>(undefined);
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

  const selectedScheduleDate = useMemo(
    () => dateFromScheduleStrings(scheduleDate, scheduleTime),
    [scheduleDate, scheduleTime]
  );

  const applyScheduleDateObject = useCallback((nextDate: Date) => {
    setScheduleDate(
      `${nextDate.getFullYear()}-${pad2(nextDate.getMonth() + 1)}-${pad2(nextDate.getDate())}`
    );
    setScheduleTime(`${pad2(nextDate.getHours())}:${pad2(nextDate.getMinutes())}`);
  }, []);

  const applyFormToFields = useCallback((next: ArticleDraftForm) => {
    setTitle(next.title);
    setChapo(next.chapo);
    setContent(next.content);
    setImageUrl(next.imageUrl);
    setCoverUrlInput(next.imageUrl ?? '');
    setCategoryId(next.categoryId);
    setIsPremium(next.isPremium);
    setScheduleDate(next.scheduleDate);
    setScheduleTime(next.scheduleTime);
    setScheduleEnabled(Boolean(next.scheduleDate));
  }, []);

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

  function buildCurrentForm(): ArticleDraftForm {
    return {
      title,
      chapo,
      content,
      imageUrl,
      categoryId,
      isPremium,
      scheduleDate: scheduleEnabled ? scheduleDate : '',
      scheduleTime: scheduleEnabled ? scheduleTime : '',
    };
  }

  function clearLocalDraftAfterServerSuccess() {
    cancelPendingLocalDraft();
    if (publisherId) {
      void removeArticleLocalDraft(publisherId, articleId ?? null);
    }
    if (mountedRef.current) {
      setLocalDraftRestored(false);
      setLocalDraftStatus('idle');
    }
  }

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

  useFocusEffect(
    useCallback(() => {
      if (publisherId) {
        void queryClient.invalidateQueries({ queryKey: ['studio', 'categories', publisherId] });
      }
      return () => {
        flushDraftRef.current();
      };
    }, [publisherId, queryClient])
  );

  const categoriesQuery = useQuery({
    queryKey: ['studio', 'categories', publisherId],
    enabled: Boolean(publisherId),
    queryFn: async () => {
      const res = await apiClient.getStudioCategories(publisherId!);
      if (!res.ok) throw new Error(res.error);
      return res.data ?? [];
    },
  });

  const articleQuery = useQuery({
    queryKey: ['studio', 'article', articleId],
    enabled: Boolean(articleId),
    queryFn: async () => {
      const res = await apiClient.getStudioArticle(articleId!);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  const article = articleQuery.data;

  function applyArticleToForm(next: StudioArticle) {
    const nextForm = formFromArticle(next);
    suppressAutoSaveFormRef.current = nextForm;
    applyFormToFields(nextForm);
    setMeta(metaFromArticle(next));
    serverUpdatedAtRef.current = next.updatedAt ?? null;
    cancelPendingLocalDraft();
    if (publisherId) {
      void removeArticleLocalDraft(publisherId, next.id);
      if (articleId && articleId !== next.id) {
        void removeArticleLocalDraft(publisherId, articleId);
      }
      setHydratedKey(articleDraftKey(publisherId, next.id));
    }
    setLocalDraftRestored(false);
    setLocalDraftStatus('idle');
  }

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
  ]);

  useEffect(() => {
    const form: ArticleDraftForm = {
      title,
      chapo,
      content,
      imageUrl,
      categoryId,
      isPremium,
      scheduleDate: scheduleEnabled ? scheduleDate : '',
      scheduleTime: scheduleEnabled ? scheduleTime : '',
    };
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
    title,
    chapo,
    content,
    imageUrl,
    categoryId,
    isPremium,
    scheduleEnabled,
    scheduleDate,
    scheduleTime,
    cancelPendingLocalDraft,
    flushPendingLocalDraft,
  ]);

  // Libère la sélection forcée juste après application pour laisser la frappe libre.
  useEffect(() => {
    if (!forcedSelection) return;
    const frame = requestAnimationFrame(() => setForcedSelection(undefined));
    return () => cancelAnimationFrame(frame);
  }, [forcedSelection]);

  const handleSelectionChange = (event: TextInputSelectionChangeEvent) => {
    const sel = event.nativeEvent.selection;
    selectionRef.current = sel;
  };

  const applyMarkdownTool = (
    kind: MarkdownFormatKind,
    options?: { url?: string; alt?: string }
  ) => {
    if (previewMode) setPreviewMode(false);
    playHaptic('Light');
    const result = insertMarkdown(content, selectionRef.current, kind, options);
    setContent(result.text);
    selectionRef.current = result.selection;
    setForcedSelection(result.selection);
  };

  async function pickInlineImage() {
    if (uploadingInlineImage) return;
    playHaptic('Light');
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    setUploadingInlineImage(true);
    setError(null);
    try {
      const url = await uploadImage(
        {
          uri: asset.uri,
          mimeType: asset.mimeType,
          fileSize: asset.fileSize,
          width: asset.width,
          height: asset.height,
        },
        'articles'
      );
      applyMarkdownTool('image', { url, alt: t('studio.inline_image_alt', 'Illustration') });
      playHaptic('Success');
    } catch (err) {
      Toast.show(
        err instanceof Error
          ? err.message
          : t('studio.error_cover', 'Envoi de l’image impossible.'),
        'error'
      );
    } finally {
      setUploadingInlineImage(false);
    }
  }

  async function refreshAfterChange(id: string, saved?: StudioArticle) {
    if (saved && typeof saved.published === 'boolean') {
      setMeta(metaFromArticle(saved));
      queryClient.setQueryData(['studio', 'article', id], saved);
    }
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['studio', 'article', id] }),
      queryClient.invalidateQueries({ queryKey: ['studio', 'articles', publisherId] }),
    ]);
  }

  function buildPayload(overrides: Partial<StudioArticleInput>): StudioArticleInput {
    const payload: StudioArticleInput = {
      publisherId: publisherId ?? undefined,
      title: title.trim(),
      content,
      contentFormat: 'markdown',
      imageUrl: imageUrl || null,
      categoryId: categoryId || null,
      seoDescription: chapo.trim() || null,
      isPremium,
      ...overrides,
    };
    if (article) {
      payload.slug = meta.slug || article.slug;
      payload.seoTitle = meta.seoTitle ?? null;
      payload.activePublisherId = publisherId ?? undefined;
      if ('status' in overrides) payload.status = overrides.status;
      if ('scheduledAt' in overrides) payload.scheduledAt = overrides.scheduledAt ?? null;
    } else {
      payload.slug = slugifyTitle(title) || undefined;
    }
    return payload;
  }

  function validateTitle(): boolean {
    if (!title.trim()) {
      const msg = t('studio.error_title_required', 'Le titre de l’article est requis.');
      setError(msg);
      Toast.show(msg, 'error');
      return false;
    }
    return true;
  }

  async function persistDraft(options: { clearLocalDraft?: boolean } = {}): Promise<string | null> {
    const clearLocalDraft = options.clearLocalDraft !== false;
    if (!publisherId) return null;
    if (!validateTitle()) return null;
    setSaving(true);
    setError(null);
    try {
      if (article) {
        const res = await apiClient.updateArticle(article.id, buildPayload({ published: false }));
        if (!res.ok) throw new Error(res.error);
        const saved = res.data;
        if (saved?.updatedAt) serverUpdatedAtRef.current = saved.updatedAt;
        await refreshAfterChange(article.id, saved && saved.id ? saved : undefined);
        if (clearLocalDraft) clearLocalDraftAfterServerSuccess();
        return article.id;
      }
      const res = await apiClient.createArticle(
        buildPayload({ published: false, status: 'DRAFT' })
      );
      if (!res.ok) throw new Error(res.error);
      const created = res.data;
      if (!created?.id) throw new Error(t('studio.error_create', 'Création impossible.'));
      if (created.updatedAt) serverUpdatedAtRef.current = created.updatedAt;
      await queryClient.invalidateQueries({ queryKey: ['studio', 'articles', publisherId] });
      if (clearLocalDraft) clearLocalDraftAfterServerSuccess();
      return created.id;
    } catch (err) {
      const rawMessage =
        err instanceof Error ? err.message : t('studio.error_save', 'Enregistrement impossible.');
      setError(
        looksLikeNetworkError(rawMessage)
          ? t(
              'studio.error_network_draft_kept',
              'Enregistrement impossible — brouillon conservé sur cet appareil.'
            )
          : rawMessage
      );
      if (publisherId && draftKey) {
        cancelPendingLocalDraft();
        const form = buildCurrentForm();
        if (hasMeaningfulArticleDraftContent(form)) {
          try {
            await saveArticleLocalDraft({
              publisherId,
              articleId: articleId ?? null,
              form,
              serverUpdatedAt: serverUpdatedAtRef.current,
            });
            if (mountedRef.current) setLocalDraftStatus('saved');
          } catch {
            if (mountedRef.current) setLocalDraftStatus('error');
          }
        }
      }
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveDraft() {
    if (busy) return;
    const id = await persistDraft();
    if (!id) return;
    playHaptic('Success');
    setPublishSheetOpen(false);
    Toast.show(t('studio.draft_saved', 'Brouillon enregistré.'), 'success');
    if (isNew) {
      router.replace(`/studio/articles/${id}` as Href);
    }
  }

  async function handleSchedule() {
    if (busy) return;
    if (meta.published) {
      setError(t('studio.error_schedule_published', 'Dépubliez l’article avant de le programmer.'));
      return;
    }
    const targetDate = dateFromScheduleStrings(scheduleDate, scheduleTime);
    if (Number.isNaN(targetDate.getTime()) || targetDate.getTime() <= Date.now()) {
      const msg = t('studio.error_schedule_past', 'La date de parution doit être dans le futur.');
      setError(msg);
      Toast.show(msg, 'error');
      return;
    }
    const iso = targetDate.toISOString();
    setScheduling(true);
    try {
      const id = await persistDraft({ clearLocalDraft: false });
      if (!id) return;
      const res = await apiClient.scheduleArticle(id, iso);
      if (!res.ok) throw new Error(res.error);
      await refreshAfterChange(id);
      clearLocalDraftAfterServerSuccess();
      setMeta((prev) => ({
        ...prev,
        published: false,
        status: 'SCHEDULED',
        scheduledAt: iso,
        hasUnpublishedChanges: false,
      }));
      playHaptic('Success');
      setPublishSheetOpen(false);
      Toast.show(t('studio.scheduled_ok', 'Publication programmée.'), 'success');
      if (isNew) router.replace(`/studio/articles/${id}` as Href);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('studio.error_schedule', 'Programmation impossible.')
      );
    } finally {
      setScheduling(false);
    }
  }

  async function handleCancelSchedule() {
    if (!article || busy) return;
    setScheduling(true);
    setError(null);
    try {
      const res = await apiClient.scheduleArticle(article.id, null);
      if (!res.ok) throw new Error(res.error);
      await refreshAfterChange(article.id);
      setMeta((prev) => ({ ...prev, status: 'DRAFT', scheduledAt: null }));
      setScheduleEnabled(false);
      setScheduleDate('');
      setScheduleTime('');
      Toast.show(t('studio.schedule_cancelled', 'Programmation annulée.'), 'success');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('studio.error_schedule', 'Programmation impossible.')
      );
    } finally {
      setScheduling(false);
    }
  }

  async function publishArticle(publishNow: boolean) {
    if (busy || !publisherId) return;
    if (!validateTitle()) return;
    if (publishNow) setPublishing(true);
    else setSaving(true);
    setError(null);
    try {
      let id = article?.id ?? null;
      if (!id) {
        id = await persistDraft({ clearLocalDraft: false });
        if (!id) return;
      }
      if (meta.status === 'SCHEDULED') {
        const cancel = await apiClient.scheduleArticle(id, null);
        if (!cancel.ok) throw new Error(cancel.error);
      }
      const res = await apiClient.updateArticle(
        id,
        buildPayload({
          published: true,
          status: 'PUBLISHED',
          scheduledAt: null,
        })
      );
      if (!res.ok) throw new Error(res.error);
      const saved = res.data;
      if (saved?.updatedAt) serverUpdatedAtRef.current = saved.updatedAt;
      await refreshAfterChange(id, saved && saved.id ? saved : undefined);
      clearLocalDraftAfterServerSuccess();
      setMeta((prev) => ({
        ...prev,
        published: true,
        status: 'PUBLISHED',
        scheduledAt: null,
        hasUnpublishedChanges: false,
      }));
      playHaptic('Success');
      setPublishSheetOpen(false);
      Toast.show(
        publishNow
          ? t('studio.published_ok', 'Article publié.')
          : t('studio.updated_live_ok', 'Article en ligne mis à jour.'),
        'success'
      );
      if (isNew) router.replace(`/studio/articles/${id}` as Href);
    } catch (err) {
      flushDraftRef.current();
      setError(
        err instanceof Error ? err.message : t('studio.error_publish', 'Publication impossible.')
      );
    } finally {
      setSaving(false);
      setPublishing(false);
    }
  }

  function confirmUnpublish() {
    if (!article || busy) return;
    Alert.alert(
      t('studio.unpublish_title', 'Dépublier l’article ?'),
      t(
        'studio.unpublish_message',
        'L’article repasse en brouillon privé et sa programmation est effacée.'
      ),
      [
        { text: t('common.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('studio.unpublish', 'Dépublier'),
          style: 'destructive',
          onPress: () => void runUnpublish(),
        },
      ]
    );
  }

  async function runUnpublish() {
    if (!article) return;
    setUnpublishing(true);
    setError(null);
    try {
      const res = await apiClient.unpublishArticle(article.id);
      if (!res.ok) throw new Error(res.error);
      await refreshAfterChange(article.id);
      setMeta((prev) => ({
        ...prev,
        published: false,
        status: 'DRAFT',
        scheduledAt: null,
        hasUnpublishedChanges: false,
      }));
      setScheduleEnabled(false);
      setScheduleDate('');
      setScheduleTime('');
      setPublishSheetOpen(false);
      Toast.show(t('studio.unpublished_ok', 'Article dépublié.'), 'success');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t('studio.error_unpublish', 'Dépublication impossible.')
      );
    } finally {
      setUnpublishing(false);
    }
  }

  function confirmDiscardDraft() {
    if (!article || busy) return;
    Alert.alert(
      t('studio.discard_title', 'Abandonner les modifications ?'),
      t('studio.discard_message', 'La version en ligne sera restaurée dans l’éditeur.'),
      [
        { text: t('common.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('studio.discard', 'Abandonner'),
          style: 'destructive',
          onPress: () => void runDiscardDraft(),
        },
      ]
    );
  }

  async function runDiscardDraft() {
    if (!article) return;
    setDiscarding(true);
    setError(null);
    try {
      const res = await apiClient.discardArticleDraft(article.id);
      if (!res.ok) throw new Error(res.error);
      const saved = res.data;
      if (saved && saved.id && typeof saved.title === 'string') {
        applyArticleToForm(saved);
        queryClient.setQueryData(['studio', 'article', article.id], saved);
      } else {
        cancelPendingLocalDraft();
        if (publisherId) {
          await removeArticleLocalDraft(publisherId, articleId ?? null);
        }
        await refreshAfterChange(article.id);
        const refreshed = queryClient.getQueryData<StudioArticle>([
          'studio',
          'article',
          article.id,
        ]);
        if (refreshed) {
          applyArticleToForm(refreshed);
        } else {
          serverUpdatedAtRef.current = null;
          setLocalDraftRestored(false);
          setLocalDraftStatus('idle');
          suppressAutoSaveFormRef.current = buildCurrentForm();
          setHydratedKey(null);
        }
      }
      setPublishSheetOpen(false);
      Toast.show(t('studio.discarded_ok', 'Brouillon abandonné.'), 'success');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('studio.error_discard', 'Abandon impossible.')
      );
    } finally {
      setDiscarding(false);
    }
  }

  function confirmDelete() {
    if (!article || busy) return;
    Alert.alert(
      t('studio.delete_title', 'Supprimer l’article ?'),
      t('studio.delete_message', 'Cette action est définitive.'),
      [
        { text: t('common.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('studio.delete', 'Supprimer'),
          style: 'destructive',
          onPress: () => void runDelete(),
        },
      ]
    );
  }

  async function runDelete() {
    if (!article || !publisherId) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await apiClient.deleteArticle(article.id, publisherId);
      if (!res.ok) throw new Error(res.error);
      clearLocalDraftAfterServerSuccess();
      await queryClient.invalidateQueries({ queryKey: ['studio', 'articles', publisherId] });
      setPublishSheetOpen(false);
      Toast.show(t('studio.deleted_ok', 'Article supprimé.'), 'success');
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace('/studio/articles' as Href);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('studio.error_delete', 'Suppression impossible.')
      );
    } finally {
      setDeleting(false);
    }
  }

  function promptIgnoreLocalDraft() {
    if (!publisherId || busy || !localDraftRestored) return;
    Alert.alert(
      t('studio.local_draft_ignore_title', 'Brouillon local restauré'),
      t(
        'studio.local_draft_restored',
        'Vos modifications non enregistrées sur cet appareil ont été reprises.'
      ),
      [
        { text: t('common.keep', 'Conserver'), style: 'cancel' },
        {
          text: t('studio.local_draft_ignore', 'Ignorer'),
          style: 'destructive',
          onPress: () => void ignoreLocalDraft(),
        },
      ]
    );
  }

  async function ignoreLocalDraft() {
    if (!publisherId || busy) return;
    cancelPendingLocalDraft();
    await removeArticleLocalDraft(publisherId, articleId ?? null);
    const serverForm = article ? formFromArticle(article) : emptyArticleDraftForm();
    suppressAutoSaveFormRef.current = serverForm;
    applyFormToFields(serverForm);
    serverUpdatedAtRef.current = article?.updatedAt ?? null;
    if (article) setMeta(metaFromArticle(article));
    setLocalDraftRestored(false);
    setLocalDraftStatus('idle');
    Toast.show(t('studio.local_draft_ignored', 'Brouillon local ignoré.'), 'info');
  }

  async function pickCover() {
    if (uploadingCover) return;
    playHaptic('Light');
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.85,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    setUploadingCover(true);
    setError(null);
    try {
      const url = await uploadImage(
        {
          uri: asset.uri,
          mimeType: asset.mimeType,
          fileSize: asset.fileSize,
          width: asset.width,
          height: asset.height,
        },
        'articles'
      );
      setImageUrl(url);
      setCoverUrlInput(url);
      playHaptic('Success');
    } catch (err) {
      Toast.show(
        err instanceof Error
          ? err.message
          : t('studio.error_cover', 'Envoi de l’image impossible.'),
        'error'
      );
    } finally {
      setUploadingCover(false);
    }
  }

  const handleBack = () => {
    flushDraftRef.current();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/studio/articles' as Href);
    }
  };

  const categories = categoriesQuery.data ?? [];
  const statusLabel = meta.published
    ? t('studio.status_published', 'Publié')
    : meta.status === 'SCHEDULED'
      ? t('studio.status_scheduled', 'Programmé')
      : meta.status === 'SUBMITTED'
        ? t('studio.status_submitted', 'En relecture')
        : t('studio.status_draft', 'Brouillon');

  const statusTone: 'success' | 'warning' | 'info' | 'neutral' = meta.published
    ? 'success'
    : meta.status === 'SCHEDULED'
      ? 'warning'
      : meta.status === 'SUBMITTED'
        ? 'info'
        : 'neutral';

  const autosaveLabel =
    localDraftStatus === 'saving'
      ? t('studio.autosave_saving', '{status} · Enregistrement…', { status: statusLabel })
      : localDraftStatus === 'saved'
        ? localDraftRestored
          ? t('studio.autosave_restored', '{status} · Restauré', { status: statusLabel })
          : t('studio.autosave_saved', '{status} · Enregistré', { status: statusLabel })
        : localDraftStatus === 'error'
          ? t('studio.autosave_error', '{status} · Hors ligne', { status: statusLabel })
          : statusLabel;

  const renderHeader = (showContinue: boolean) => (
    <CustomSubHeader
      onBackPress={handleBack}
      centerComponent={
        <Pressable
          disabled={!localDraftRestored}
          onPress={promptIgnoreLocalDraft}
          accessibilityRole={localDraftRestored ? 'button' : 'text'}
          accessibilityLabel={autosaveLabel}
          style={[styles.headerCenter, showContinue ? styles.headerCenterWithCta : null]}
        >
          <NativeText variant="footnoteStrong" numberOfLines={1} align="center">
            {isNew
              ? t('studio.new_article', 'Nouvel article')
              : t('studio.edit_article', 'Article')}
          </NativeText>
          <View style={styles.autosaveRow}>
            {localDraftStatus === 'saving' ? (
              <NativeSpinner size="small" color={palette.textSecondary} />
            ) : localDraftStatus === 'saved' ? (
              <Check size={12} color={palette.success} strokeWidth={2.5} />
            ) : localDraftStatus === 'error' ? (
              <CloudOff size={12} color={palette.destructive} strokeWidth={2.2} />
            ) : null}
            <NativeText
              variant="micro"
              tone={localDraftStatus === 'error' ? 'danger' : 'secondary'}
              numberOfLines={1}
            >
              {autosaveLabel}
            </NativeText>
          </View>
        </Pressable>
      }
      rightComponent={
        showContinue ? (
          <View style={styles.headerCtaAnchor}>
            <NativeButton
              label={t('studio.action_continue', 'Continuer')}
              variant="primary"
              size="sm"
              shape="pill"
              disabled={busy}
              onPress={() => {
                playHaptic('Light');
                setPublishSheetOpen(true);
              }}
              accessibilityLabel={t('studio.action_continue', 'Continuer')}
            />
          </View>
        ) : undefined
      }
    />
  );

  const renderGuardState = (child: ReactNode) => (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      {renderHeader(false)}
      <View style={[styles.guardBody, { paddingTop: insets.top + 68 }]}>{child}</View>
    </View>
  );

  if (workspaceLoading) {
    return renderGuardState(
      <NativeLoadingState label={t('studio.loading', 'Chargement du studio…')} />
    );
  }
  if (workspaceError) {
    return renderGuardState(
      <NativeErrorState
        message={t('studio.error_workspace', 'Impossible de charger votre espace créateur.')}
        onRetry={refetchWorkspace}
        retryLabel={t('common.retry', 'Réessayer')}
      />
    );
  }
  if (!publisherId) {
    return renderGuardState(
      <NativeEmptyState
        title={t('studio.no_workspace_title', 'Aucune publication')}
        message={t(
          'studio.no_workspace_message',
          'Aucune publication personnelle n’est associée à ce compte.'
        )}
      />
    );
  }
  if (!isCreator) {
    return renderGuardState(
      <NativeEmptyState
        title={t('studio.restricted_title', 'Accès réservé')}
        message={t(
          'studio.restricted_message',
          'Le studio est réservé aux créateurs et aux administrateurs.'
        )}
      />
    );
  }
  if (!isNew && articleQuery.isPending) {
    return renderGuardState(
      <NativeLoadingState label={t('studio.loading_article', 'Chargement de l’article…')} />
    );
  }
  if (!isNew && (articleQuery.isError || !article)) {
    return renderGuardState(
      <NativeErrorState
        message={t('studio.error_article', 'Impossible de charger cet article.')}
        onRetry={() => void articleQuery.refetch()}
        retryLabel={t('common.retry', 'Réessayer')}
      />
    );
  }

  const toolbarItems: ArticleToolbarItem[] = [
    {
      key: 'h2',
      label: t('studio.md_h2', 'Sous-titre H2'),
      icon: Heading2,
      onPress: () => applyMarkdownTool('h2'),
    },
    {
      key: 'bold',
      label: t('studio.md_bold', 'Gras'),
      icon: Bold,
      onPress: () => applyMarkdownTool('bold'),
    },
    {
      key: 'italic',
      label: t('studio.md_italic', 'Italique'),
      icon: Italic,
      onPress: () => applyMarkdownTool('italic'),
    },
    {
      key: 'quote',
      label: t('studio.md_quote', 'Citation'),
      icon: Quote,
      onPress: () => applyMarkdownTool('quote'),
    },
    {
      key: 'list',
      label: t('studio.md_list', 'Liste'),
      icon: List,
      onPress: () => applyMarkdownTool('list'),
    },
    {
      key: 'link',
      label: t('studio.md_link', 'Lien'),
      icon: Link2,
      onPress: () => applyMarkdownTool('link'),
    },
    {
      key: 'image',
      label: t('studio.md_image', 'Insérer une image'),
      icon: ImagePlus,
      loading: uploadingInlineImage,
      onPress: () => void pickInlineImage(),
    },
  ];

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      {renderHeader(true)}

      <NativeKeyboardAvoidingView behavior="padding" automaticOffset style={styles.flex}>
        {/* ─── Toile d'écriture plein cadre opaque (#000 OLED / #FFF) ─── */}
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[
            styles.canvas,
            {
              paddingTop: insets.top + 68,
              paddingBottom: NATIVE_SPACING.xl,
            },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          {error ? <NativeInlineMessage message={error} tone="danger" /> : null}

          {previewMode ? (
            <MarkdownPreview title={title} chapo={chapo} content={content} imageUrl={imageUrl} />
          ) : (
            <ArticleEditorCanvas
              title={title}
              chapo={chapo}
              content={content}
              busy={busy}
              forcedSelection={forcedSelection}
              onChangeTitle={(value) => {
                setTitle(value);
                if (error) setError(null);
              }}
              onChangeChapo={setChapo}
              onChangeContent={setContent}
              onSelectionChange={handleSelectionChange}
            />
          )}
        </ScrollView>

        {/* ─── Barre d'outils Markdown en flux normal (jamais par-dessus le texte) ─── */}
        <ArticleMarkdownToolbar
          items={toolbarItems}
          busy={busy}
          previewMode={previewMode}
          bottomPadding={Math.max(insets.bottom, 8)}
          onTogglePreview={() => setPreviewMode((prev) => !prev)}
        />
      </NativeKeyboardAvoidingView>

      <ArticlePublishSheet
        visible={publishSheetOpen}
        bottomInset={insets.bottom}
        isNew={isNew}
        busy={busy}
        saving={saving}
        publishing={publishing}
        scheduling={scheduling}
        unpublishing={unpublishing}
        discarding={discarding}
        deleting={deleting}
        uploadingCover={uploadingCover}
        statusLabel={statusLabel}
        statusTone={statusTone}
        meta={meta}
        localDraftRestored={localDraftRestored}
        workspaces={workspaces}
        selectedWorkspace={selectedWorkspace}
        meName={me?.name}
        imageUrl={imageUrl}
        coverUrlInput={coverUrlInput}
        categories={categories}
        categoryId={categoryId}
        isPremium={isPremium}
        scheduleEnabled={scheduleEnabled}
        scheduleDate={scheduleDate}
        selectedScheduleDate={selectedScheduleDate}
        onClose={() => setPublishSheetOpen(false)}
        onIgnoreLocalDraft={() => void ignoreLocalDraft()}
        onSelectWorkspace={selectWorkspace}
        onRemoveCover={() => {
          playHaptic('Light');
          setImageUrl(null);
          setCoverUrlInput('');
        }}
        onPickCover={() => void pickCover()}
        onChangeCoverUrl={(value) => {
          setCoverUrlInput(value);
          const trimmed = value.trim();
          if (!trimmed) {
            setImageUrl(null);
          } else if (/^https?:\/\//i.test(trimmed)) {
            setImageUrl(trimmed);
          }
        }}
        onSelectCategory={setCategoryId}
        onTogglePremium={setIsPremium}
        onToggleSchedule={setScheduleEnabled}
        onApplyScheduleDate={applyScheduleDateObject}
        onPublish={(immediate) => void publishArticle(immediate)}
        onSaveDraft={() => void handleSaveDraft()}
        onDiscardDraft={confirmDiscardDraft}
        onUnpublish={confirmUnpublish}
        onSchedule={() => void handleSchedule()}
        onCancelSchedule={() => void handleCancelSchedule()}
        onDelete={confirmDelete}
      />
    </View>
  );
}
