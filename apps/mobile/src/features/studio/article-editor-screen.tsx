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

import type { ArticleReviewFeedback, StudioArticle, StudioArticleInput } from '@qoe/sdk/mobile';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect, type Href } from 'expo-router';
import {
  Bold,
  Check,
  CloudOff,
  Code2,
  Ellipsis,
  Eye,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Lock,
  Quote,
  Redo2,
  Undo2,
  X,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Alert,
  Platform,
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
  NativeDropdownMenu,
  NativeEmptyState,
  NativeErrorState,
  NativeGlassSurface,
  NativeInlineMessage,
  NativeKeyboardAvoidingView,
  NativeLoadingState,
  NativeSpinner,
  NativeText,
  NativeTextField,
  Toast,
  useNativeTheme,
  type NativeMenuAction,
} from '@/components/ui';
import { buildArticleShareUrl } from '@/features/article/article-share';
import {
  articleDraftKey,
  emptyArticleDraftForm,
  type ArticleDraftForm,
} from '@/features/studio/article-draft';
import { removeArticleLocalDraft } from '@/features/studio/article-draft-storage';
import { ArticleCollaboratorsSheet } from '@/features/studio/editor/article-collaborators-sheet';
import { ArticleEditorCanvas } from '@/features/studio/editor/article-editor-canvas';
import {
  countArticleWords,
  dateFromScheduleStrings,
  estimateReadingMinutes,
  formFromArticle,
  looksLikeMarkdownPaste,
  looksLikeNetworkError,
  metaFromArticle,
  pad2,
  slugifyTitle,
  type ArticleMeta,
} from '@/features/studio/editor/article-editor-helpers';
import { ArticleHistorySheet } from '@/features/studio/editor/article-history-sheet';
import { articleEditorStyles as styles } from '@/features/studio/editor/article-editor-styles';
import { MarkdownPreview } from '@/features/studio/editor/article-markdown-preview';
import {
  ArticleMarkdownToolbar,
  type ArticleToolbarItem,
} from '@/features/studio/editor/article-markdown-toolbar';
import { ArticlePublishSheet } from '@/features/studio/editor/article-publish-sheet';
import { ArticlePublishedSheet } from '@/features/studio/editor/article-published-sheet';
import {
  ArticleRichEditor,
  type ArticleRichEditorHandle,
  type RichActiveFormats,
  type RichCollabState,
} from '@/features/studio/editor/article-rich-editor';
import { looksLikeHtml } from '@/features/studio/editor/rich/editor-format';
import { useArticleCollabSession } from '@/features/studio/editor/use-article-collab-token';
import { useArticleLocalDraft } from '@/features/studio/editor/use-article-local-draft';
import {
  insertMarkdown,
  type MarkdownFormatKind,
  type TextSelection,
} from '@/features/studio/markdown-insert';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { env } from '@/lib/env';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { uploadImage } from '@/lib/upload';

const DEFAULT_ACTIVE_FORMATS: RichActiveFormats = {
  bold: false,
  italic: false,
  h2: false,
  h3: false,
  quote: false,
  list: false,
  orderedList: false,
  codeBlock: false,
  link: false,
  canUndo: false,
  canRedo: false,
};

const DEFAULT_COLLAB_STATE: RichCollabState = {
  status: 'idle',
  connected: false,
  synced: false,
  peerCount: 0,
  peers: [],
  error: null,
};

export function ArticleEditorScreen({ articleId }: { articleId?: string }) {
  const { palette, scheme } = useNativeTheme();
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
  const [allowDownload, setAllowDownload] = useState(true);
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
  const [markdownPasteHint, setMarkdownPasteHint] = useState(false);
  const [publishSheetOpen, setPublishSheetOpen] = useState(false);
  const [historySheetOpen, setHistorySheetOpen] = useState(false);
  const [collaboratorsSheetOpen, setCollaboratorsSheetOpen] = useState(false);
  const [publishedCelebration, setPublishedCelebration] = useState<{
    id: string;
    title: string;
    shareUrl: string | null;
    replaceOnClose: boolean;
  } | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingInlineImage, setUploadingInlineImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [unpublishing, setUnpublishing] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [transferring, setTransferring] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [forking, setForking] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [sendingTestEmail, setSendingTestEmail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy =
    saving ||
    scheduling ||
    publishing ||
    unpublishing ||
    discarding ||
    deleting ||
    transferring ||
    reviewing ||
    forking ||
    sendingEmail ||
    sendingTestEmail;

  const selectionRef = useRef<TextSelection>({ start: 0, end: 0 });
  const richEditorRef = useRef<ArticleRichEditorHandle | null>(null);
  const contentFormatRef = useRef<'markdown' | 'html'>('markdown');
  const [forcedSelection, setForcedSelection] = useState<TextSelection | undefined>(undefined);
  const [richFormats, setRichFormats] = useState<RichActiveFormats>(DEFAULT_ACTIVE_FORMATS);
  const [collabState, setCollabState] = useState<RichCollabState>(DEFAULT_COLLAB_STATE);
  const useRichEditor = Platform.OS !== 'web';
  const collabEnabled = useRichEditor && !isNew && Boolean(articleId) && Boolean(env.collabUrl);
  const { token: collabToken, collabUser } = useArticleCollabSession(collabEnabled, me);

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

  const currentForm = useMemo<ArticleDraftForm>(
    () => ({
      title,
      chapo,
      content,
      imageUrl,
      categoryId,
      isPremium,
      scheduleDate: scheduleEnabled ? scheduleDate : '',
      scheduleTime: scheduleEnabled ? scheduleTime : '',
    }),
    [
      title,
      chapo,
      content,
      imageUrl,
      categoryId,
      isPremium,
      scheduleEnabled,
      scheduleDate,
      scheduleTime,
    ]
  );

  function buildCurrentForm(): ArticleDraftForm {
    return currentForm;
  }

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
  const loadedArticleId = article?.id;
  const loadedAllowDownload = article?.allowDownload;

  useEffect(() => {
    if (loadedArticleId && typeof loadedAllowDownload === 'boolean') {
      setAllowDownload(loadedAllowDownload);
    }
  }, [loadedArticleId, loadedAllowDownload]);

  const reviewFeedbackQuery = useQuery<ArticleReviewFeedback | null>({
    queryKey: ['studio', 'article', articleId, 'review-feedback'],
    enabled: Boolean(articleId) && publishSheetOpen,
    queryFn: async () => {
      const res = await apiClient.getArticleReviewFeedback(articleId!);
      if (!res.ok) return null;
      return res.data && 'id' in res.data ? res.data : null;
    },
  });

  const {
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
  } = useArticleLocalDraft({
    publisherId,
    articleId,
    draftKey,
    hydratedKey,
    isNew,
    article,
    form: currentForm,
    setHydratedKey,
    applyFormToFields,
    setMeta,
  });

  useFocusEffect(
    useCallback(() => {
      if (publisherId) {
        void queryClient.invalidateQueries({ queryKey: ['studio', 'categories', publisherId] });
      }
      return () => {
        flushDraftRef.current();
      };
    }, [publisherId, queryClient, flushDraftRef])
  );

  function applyArticleToForm(next: StudioArticle) {
    const nextForm = formFromArticle(next);
    suppressAutoSaveFormRef.current = nextForm;
    applyFormToFields(nextForm);
    richEditorRef.current?.setContent(nextForm.content);
    contentFormatRef.current = looksLikeHtml(nextForm.content) ? 'html' : 'markdown';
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
    if (useRichEditor) {
      if (kind === 'link' && !options?.url && Platform.OS === 'ios') {
        Alert.prompt(
          t('studio.md_link', 'Lien'),
          t('studio.md_link_prompt', 'Collez l’URL (laissez vide pour retirer le lien)'),
          [
            { text: t('common.cancel', 'Annuler'), style: 'cancel' },
            {
              text: t('common.ok', 'OK'),
              onPress: (value?: string) =>
                richEditorRef.current?.exec('link', { url: (value ?? '').trim() }),
            },
          ],
          'plain-text'
        );
        return;
      }
      richEditorRef.current?.exec(kind, options);
      return;
    }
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
      if (useRichEditor) {
        if (Platform.OS === 'ios') {
          Alert.prompt(
            t('studio.inline_image_alt_title', 'Texte alternatif (optionnel)'),
            t('studio.inline_image_alt_help', 'Décrit l’image pour les lecteurs et le SEO.'),
            [
              {
                text: t('common.skip', 'Passer'),
                style: 'cancel',
                onPress: () =>
                  richEditorRef.current?.exec('image', {
                    url,
                    alt: t('studio.inline_image_alt', 'Illustration'),
                  }),
              },
              {
                text: t('common.insert', 'Insérer'),
                onPress: (alt?: string) =>
                  richEditorRef.current?.exec('image', {
                    url,
                    alt: (alt ?? '').trim() || t('studio.inline_image_alt', 'Illustration'),
                  }),
              },
            ],
            'plain-text'
          );
        } else {
          richEditorRef.current?.exec('image', {
            url,
            alt: t('studio.inline_image_alt', 'Illustration'),
          });
        }
      } else {
        applyMarkdownTool('image', { url, alt: t('studio.inline_image_alt', 'Illustration') });
      }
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
      contentFormat: contentFormatRef.current,
      imageUrl: imageUrl || null,
      categoryId: categoryId || null,
      seoDescription: chapo.trim() || null,
      isPremium,
      allowDownload,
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
      await saveLocalDraftNow(buildCurrentForm());
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleAllowDownload(next: boolean) {
    setAllowDownload(next);
    if (!article) return;
    const res = await apiClient.setArticleAllowDownload(article.id, next);
    if (!res.ok) {
      setAllowDownload(!next);
      Toast.show(
        res.error || t('studio.error_download_toggle', 'Mise à jour impossible.'),
        'error'
      );
      return;
    }
    playHaptic('Selection');
    await queryClient.invalidateQueries({ queryKey: ['studio', 'article', article.id] });
  }

  async function handleTransferWorkspace(targetPublisherId: string) {
    if (!article || busy) return;
    setTransferring(true);
    setError(null);
    try {
      const res = await apiClient.transferArticle(article.id, { targetPublisherId });
      if (!res.ok) throw new Error(res.error);
      selectWorkspace(targetPublisherId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['studio', 'articles'] }),
        queryClient.invalidateQueries({ queryKey: ['studio', 'article', article.id] }),
      ]);
      playHaptic('Success');
      setPublishSheetOpen(false);
      Toast.show(t('studio.transfer_ok', 'Article transféré.'), 'success');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('studio.transfer_error', 'Transfert impossible.')
      );
    } finally {
      setTransferring(false);
    }
  }

  async function handleForkPersonal() {
    if (!article || busy) return;
    setForking(true);
    setError(null);
    try {
      const res = await apiClient.forkArticleToPersonal(article.id);
      if (!res.ok) throw new Error(res.error);
      playHaptic('Success');
      setPublishSheetOpen(false);
      Toast.show(
        res.data.alreadyExisted
          ? t('studio.fork_personal_existing', 'Ouverture de votre copie personnelle.')
          : t('studio.fork_personal_created', 'Copie personnelle créée.'),
        'success'
      );
      router.push(`/studio/articles/${res.data.id}` as Href);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t('studio.fork_personal_error', 'Duplication impossible.')
      );
    } finally {
      setForking(false);
    }
  }

  async function handleReviewDecision(approve: boolean, comment: string) {
    if (!article || busy) return;
    setReviewing(true);
    setError(null);
    try {
      const res = await apiClient.reviewArticle(article.id, {
        approve,
        ...(comment ? { comment } : {}),
      });
      if (!res.ok) throw new Error(res.error);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['studio', 'article', article.id] }),
        queryClient.invalidateQueries({
          queryKey: ['studio', 'article', article.id, 'review-feedback'],
        }),
        queryClient.invalidateQueries({ queryKey: ['studio', 'articles', publisherId] }),
      ]);
      playHaptic('Success');
      setPublishSheetOpen(false);
      Toast.show(
        approve
          ? t('studio.review_approved_ok', 'Article approuvé et publié.')
          : t('studio.review_rejected_ok', 'Retour envoyé à l’auteur.'),
        'success'
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t('studio.review_error', 'Action de relecture impossible.')
      );
    } finally {
      setReviewing(false);
    }
  }

  async function handleSendTestEmail() {
    if (!article || busy) return;
    setSendingTestEmail(true);
    setError(null);
    try {
      const res = await apiClient.sendArticleTestEmail(article.id);
      if (!res.ok) throw new Error(res.error);
      playHaptic('Success');
      Toast.show(t('studio.test_email_sent', 'Email de test envoyé à votre adresse.'), 'success');
    } catch (err) {
      Toast.show(
        err instanceof Error
          ? err.message
          : t('studio.test_email_error', 'Envoi de test impossible.'),
        'error'
      );
    } finally {
      setSendingTestEmail(false);
    }
  }

  async function handleSendNewsletter() {
    if (!article || busy) return;
    setSendingEmail(true);
    setError(null);
    try {
      const res = await apiClient.sendArticleEmail(article.id, {
        subject: title.trim() || undefined,
        previewText: chapo.trim() || undefined,
      });
      if (!res.ok) throw new Error(res.error);
      playHaptic('Success');
      Toast.show(
        t('studio.newsletter_sent', 'Newsletter en cours d’envoi aux abonnés.'),
        'success'
      );
    } catch (err) {
      Toast.show(
        err instanceof Error
          ? err.message
          : t('studio.newsletter_send_error', 'Envoi newsletter impossible.'),
        'error'
      );
    } finally {
      setSendingEmail(false);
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
      if (publishNow) {
        const shareSlug = saved?.slug || meta.slug || slugifyTitle(title);
        const shareUrl = shareSlug
          ? buildArticleShareUrl({
              slug: shareSlug,
              title: title.trim(),
              publisher: { subdomain: selectedWorkspace?.slug },
            })
          : null;
        setPublishedCelebration({
          id,
          title: title.trim(),
          shareUrl,
          replaceOnClose: isNew,
        });
      } else {
        Toast.show(t('studio.updated_live_ok', 'Article en ligne mis à jour.'), 'success');
        if (isNew) router.replace(`/studio/articles/${id}` as Href);
      }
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
    richEditorRef.current?.setContent(serverForm.content);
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

  const collabLabel =
    collabState.status === 'idle'
      ? null
      : collabState.status === 'connecting'
        ? t('studio.collab_connecting', 'Connexion…')
        : collabState.status === 'error' || collabState.status === 'disconnected'
          ? t('studio.collab_offline', 'Hors ligne')
          : !collabState.synced
            ? t('studio.collab_syncing', 'Synchro…')
            : collabState.peerCount > 0
              ? t('studio.collab_peers', '{count} éditeurs', {
                  count: collabState.peerCount + 1,
                })
              : t('studio.collab_synced', 'En direct');

  const editorMenuActions = useMemo<NativeMenuAction[]>(
    () => [
      {
        id: 'collaborators',
        title: t('studio.collab_title', 'Collaborateurs'),
        sfSymbol: 'person.2',
      },
      {
        id: 'history',
        title: t('studio.history_title', 'Versions & journal'),
        sfSymbol: 'clock.arrow.circlepath',
      },
      {
        id: 'analytics',
        title: t('studio.article_stats_cta', 'Statistiques'),
        sfSymbol: 'chart.bar',
      },
    ],
    []
  );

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
              {collabLabel ? `${autosaveLabel} · ${collabLabel}` : autosaveLabel}
            </NativeText>
            {collabState.peers.length > 0 ? (
              <View style={styles.peerDotsRow}>
                {collabState.peers.slice(0, 3).map((peer, idx) => (
                  <View
                    key={`${peer.name}-${idx}`}
                    style={[styles.peerDot, { backgroundColor: peer.color }]}
                  />
                ))}
              </View>
            ) : null}
          </View>
        </Pressable>
      }
      rightComponent={
        showContinue ? (
          <View style={styles.headerCtaAnchor}>
            {!isNew && article ? (
              <NativeDropdownMenu
                title={t('studio.editor_more_title', 'Article')}
                actions={editorMenuActions}
                onSelect={(actionId) => {
                  playHaptic('Light');
                  if (actionId === 'collaborators') setCollaboratorsSheetOpen(true);
                  if (actionId === 'history') setHistorySheetOpen(true);
                  if (actionId === 'analytics') {
                    router.push(`/studio/analytics/${article.id}` as Href);
                  }
                }}
              >
                <NativeGlassSurface
                  tier="chrome"
                  interactive
                  colorScheme={scheme}
                  borderRadius={17}
                  containerStyle={styles.headerMoreButton}
                  style={styles.headerMoreButton}
                >
                  <Ellipsis size={18} color={palette.text} strokeWidth={2} />
                </NativeGlassSurface>
              </NativeDropdownMenu>
            ) : null}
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
    ...(useRichEditor
      ? [
          {
            key: 'undo',
            label: t('studio.md_undo', 'Annuler'),
            icon: Undo2,
            disabled: !richFormats.canUndo,
            onPress: () => richEditorRef.current?.exec('undo'),
          },
          {
            key: 'redo',
            label: t('studio.md_redo', 'Rétablir'),
            icon: Redo2,
            disabled: !richFormats.canRedo,
            onPress: () => richEditorRef.current?.exec('redo'),
          },
        ]
      : []),
    {
      key: 'h2',
      label: t('studio.md_h2', 'Sous-titre H2'),
      icon: Heading2,
      active: useRichEditor && richFormats.h2,
      onPress: () => applyMarkdownTool('h2'),
    },
    ...(useRichEditor
      ? [
          {
            key: 'h3',
            label: t('studio.md_h3', 'Sous-titre H3'),
            icon: Heading3,
            active: richFormats.h3,
            onPress: () => richEditorRef.current?.exec('h3'),
          },
        ]
      : []),
    {
      key: 'bold',
      label: t('studio.md_bold', 'Gras'),
      icon: Bold,
      active: useRichEditor && richFormats.bold,
      onPress: () => applyMarkdownTool('bold'),
    },
    {
      key: 'italic',
      label: t('studio.md_italic', 'Italique'),
      icon: Italic,
      active: useRichEditor && richFormats.italic,
      onPress: () => applyMarkdownTool('italic'),
    },
    {
      key: 'quote',
      label: t('studio.md_quote', 'Citation'),
      icon: Quote,
      active: useRichEditor && richFormats.quote,
      onPress: () => applyMarkdownTool('quote'),
    },
    {
      key: 'list',
      label: t('studio.md_list', 'Liste'),
      icon: List,
      active: useRichEditor && richFormats.list,
      onPress: () => applyMarkdownTool('list'),
    },
    ...(useRichEditor
      ? [
          {
            key: 'orderedList',
            label: t('studio.md_ordered_list', 'Liste numérotée'),
            icon: ListOrdered,
            active: richFormats.orderedList,
            onPress: () => richEditorRef.current?.exec('orderedList'),
          },
          {
            key: 'codeBlock',
            label: t('studio.md_code_block', 'Bloc de code'),
            icon: Code2,
            active: richFormats.codeBlock,
            onPress: () => richEditorRef.current?.exec('codeBlock'),
          },
          {
            key: 'paywall',
            label: t('studio.md_paywall', 'Séparateur paywall'),
            icon: Lock,
            onPress: () => {
              playHaptic('Light');
              richEditorRef.current?.exec('paywall');
            },
          },
        ]
      : []),
    {
      key: 'link',
      label: t('studio.md_link', 'Lien'),
      icon: Link2,
      active: useRichEditor && richFormats.link,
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

          {markdownPasteHint && !previewMode ? (
            <View
              style={[
                styles.markdownHintRow,
                { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
              ]}
            >
              <NativeText variant="caption" tone="secondary" style={styles.flex}>
                {t('studio.md_paste_detected', 'Mise en forme détectée')}
              </NativeText>
              <View style={styles.markdownHintActions}>
                <NativeButton
                  label={t('studio.md_preview_cta', 'Aperçu')}
                  variant="secondary"
                  size="sm"
                  shape="pill"
                  icon={<Eye size={13} color={palette.text} strokeWidth={2} />}
                  onPress={() => {
                    playHaptic('Selection');
                    setMarkdownPasteHint(false);
                    setPreviewMode(true);
                  }}
                />
                <Pressable
                  onPress={() => setMarkdownPasteHint(false)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={t('common.close', 'Fermer')}
                >
                  <X size={16} color={palette.textTertiary} strokeWidth={2} />
                </Pressable>
              </View>
            </View>
          ) : null}

          {previewMode ? (
            <MarkdownPreview title={title} chapo={chapo} content={content} imageUrl={imageUrl} />
          ) : useRichEditor ? (
            <View style={styles.flex}>
              <NativeTextField
                variant="bare"
                value={title}
                onChangeText={(value) => {
                  setTitle(value);
                  if (error) setError(null);
                }}
                placeholder={t('studio.field_title_placeholder', 'Titre de l’article…')}
                accessibilityLabel={t('studio.field_title', 'Titre')}
                multiline
                scrollEnabled={false}
                maxLength={300}
                editable={!busy}
                inputStyle={styles.richTitleInput}
              />
              <NativeTextField
                variant="bare"
                value={chapo}
                onChangeText={setChapo}
                placeholder={t('studio.field_chapo_placeholder', 'Ajouter un chapô ou résumé…')}
                accessibilityLabel={t('studio.field_chapo', 'Chapô')}
                multiline
                scrollEnabled={false}
                maxLength={320}
                editable={!busy}
                inputStyle={[styles.richChapoInput, { color: palette.textSecondary }]}
              />
              {(() => {
                const words = countArticleWords(content);
                const minutes = estimateReadingMinutes(words);
                return (
                  <View style={styles.richMetaRow}>
                    <View style={[styles.richMetaDivider, { backgroundColor: palette.border }]} />
                    {words > 0 ? (
                      <NativeText
                        variant="micro"
                        tone="tertiary"
                        tabularNums
                        style={styles.richMetaLabel}
                      >
                        {t('studio.editor_stats', '{words} mots · {minutes} min', {
                          words,
                          minutes,
                        })}
                      </NativeText>
                    ) : null}
                  </View>
                );
              })()}
              <ArticleRichEditor
                ref={richEditorRef}
                initialContent={content}
                placeholder={t(
                  'studio.field_content_placeholder',
                  'Commencez à écrire votre article…'
                )}
                editable={!busy}
                collabUrl={collabEnabled ? env.collabUrl : undefined}
                roomId={collabEnabled ? articleId : undefined}
                token={collabEnabled ? collabToken : undefined}
                user={collabUser}
                onChange={({ html }) => {
                  contentFormatRef.current = 'html';
                  setContent(html);
                }}
                onSelectionChange={setRichFormats}
                onCollabStateChange={setCollabState}
              />
            </View>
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
              onChangeContent={(next) => {
                if (looksLikeMarkdownPaste(content, next)) {
                  setMarkdownPasteHint(true);
                }
                setContent(next);
              }}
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
        allowDownload={allowDownload}
        reviewFeedback={reviewFeedbackQuery.data ?? null}
        transferring={transferring}
        reviewing={reviewing}
        forking={forking}
        sendingEmail={sendingEmail}
        sendingTestEmail={sendingTestEmail}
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
        onToggleAllowDownload={(next) => void handleToggleAllowDownload(next)}
        onChangeSlug={(slug) => setMeta((prev) => ({ ...prev, slug }))}
        onChangeSeoTitle={(seoTitle) => setMeta((prev) => ({ ...prev, seoTitle }))}
        onTransferWorkspace={(targetId) => void handleTransferWorkspace(targetId)}
        onForkPersonal={() => void handleForkPersonal()}
        onReviewDecision={(approve, comment) => void handleReviewDecision(approve, comment)}
        onSendTestEmail={() => void handleSendTestEmail()}
        onSendNewsletter={() => void handleSendNewsletter()}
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

      <ArticlePublishedSheet
        visible={Boolean(publishedCelebration)}
        bottomInset={insets.bottom}
        title={publishedCelebration?.title ?? ''}
        shareUrl={publishedCelebration?.shareUrl}
        onClose={() => {
          const closing = publishedCelebration;
          setPublishedCelebration(null);
          if (closing?.replaceOnClose) {
            router.replace(`/studio/articles/${closing.id}` as Href);
          }
        }}
      />

      {!isNew && article ? (
        <>
          <ArticleHistorySheet
            visible={historySheetOpen}
            articleId={article.id}
            bottomInset={insets.bottom}
            onClose={() => setHistorySheetOpen(false)}
            onRestored={(restored) => applyArticleToForm(restored)}
          />
          <ArticleCollaboratorsSheet
            visible={collaboratorsSheetOpen}
            articleId={article.id}
            currentUserId={me?.id ?? null}
            bottomInset={insets.bottom}
            onClose={() => setCollaboratorsSheetOpen(false)}
          />
        </>
      ) : null}
    </View>
  );
}
