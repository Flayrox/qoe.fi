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
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect, type Href } from 'expo-router';
import {
  Bold,
  Calendar,
  Check,
  CloudOff,
  Eye,
  Heading2,
  ImagePlus,
  Italic,
  Link2,
  List,
  Pencil,
  Quote,
  X,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Alert,
  AppState,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type TextInputSelectionChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  NATIVE_RADII,
  NATIVE_SPACING,
  NativeAvatar,
  NativeBadge,
  NativeButton,
  NativeDateTimePicker,
  NativeEmptyState,
  NativeErrorState,
  NativeFilterChip,
  NativeInlineMessage,
  NativeKeyboardAvoidingView,
  NativeLoadingState,
  NativeSheet,
  NativeSpinner,
  NativeText,
  NativeTextField,
  NativeToggleRow,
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
import {
  insertMarkdown,
  parseMarkdownInlineSpans,
  parseMarkdownPreviewBlocks,
  type MarkdownFormatKind,
  type TextSelection,
} from '@/features/studio/markdown-insert';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { workspaceRoleLabel, workspaceUser } from '@/features/studio/studio-workspace-meta';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { uploadImage } from '@/lib/upload';

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function toDateInput(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function toTimeInput(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function defaultFutureDate(): Date {
  const next = new Date(Date.now() + 60 * 60 * 1000);
  next.setMinutes(0, 0, 0);
  if (next.getTime() <= Date.now() + 5 * 60 * 1000) {
    next.setHours(next.getHours() + 1);
  }
  return next;
}

function dateFromScheduleStrings(dateValue: string, timeValue: string): Date {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue.trim());
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(timeValue.trim());
  if (!dateMatch) return defaultFutureDate();
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hours = timeMatch ? Number(timeMatch[1]) : 9;
  const minutes = timeMatch ? Number(timeMatch[2]) : 0;
  const parsed = new Date(year, month - 1, day, hours, minutes, 0, 0);
  return Number.isNaN(parsed.getTime()) ? defaultFutureDate() : parsed;
}

function formatScheduledLabel(value: string | Date | null | undefined): string {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return typeof value === 'string' ? value : '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}/${date.getFullYear()} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  }
}

function slugifyTitle(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '')
    .slice(0, 120);
}

function looksLikeNetworkError(message: string): boolean {
  return /(r[ée]seau|network|fetch|timeout|d[ée]lai|abort|connexion|offline|joindre|r[ée]pond|indisponible)/i.test(
    message
  );
}

const EDITORIAL_TITLE_FONT =
  Platform.OS === 'web'
    ? '"Newsreader_700Bold", "Newsreader", ui-serif, Georgia, serif'
    : 'Newsreader_700Bold';

const EDITORIAL_SUBTITLE_FONT =
  Platform.OS === 'web'
    ? '"Newsreader_400Regular", "Newsreader", ui-serif, Georgia, serif'
    : 'Newsreader_400Regular';

interface ArticleMeta {
  published: boolean;
  status: string;
  scheduledAt: string | null;
  hasUnpublishedChanges: boolean;
  slug: string;
  seoTitle: string | null;
}

function metaFromArticle(article: StudioArticle): ArticleMeta {
  return {
    published: Boolean(article.published),
    status: article.status || (article.published ? 'PUBLISHED' : 'DRAFT'),
    scheduledAt: article.scheduledAt ?? null,
    hasUnpublishedChanges: Boolean(article.hasUnpublishedChanges),
    slug: article.slug,
    seoTitle: article.seoTitle ?? null,
  };
}

function formFromArticle(article: StudioArticle): ArticleDraftForm {
  const scheduledAt = article.scheduledAt;
  return {
    title: article.title ?? '',
    chapo: article.seoDescription ?? '',
    content: article.content ?? '',
    imageUrl: article.imageUrl ?? null,
    categoryId: article.categoryId ?? article.category?.id ?? null,
    isPremium: Boolean(article.isPremium),
    scheduleDate: scheduledAt ? toDateInput(scheduledAt) : '',
    scheduleTime: scheduledAt ? toTimeInput(scheduledAt) : '',
  };
}

function MarkdownInlineText({
  text,
  variant = 'editorialBody',
  italic = false,
}: {
  text: string;
  variant?: 'editorialBody' | 'editorialQuote' | 'body';
  italic?: boolean;
}) {
  const { palette } = useNativeTheme();
  const spans = useMemo(() => parseMarkdownInlineSpans(text), [text]);
  return (
    <NativeText variant={variant} italic={italic}>
      {spans.map((span, idx) => {
        if (span.bold) {
          return (
            <NativeText key={idx} variant={variant} italic={italic} style={styles.mdBold}>
              {span.text}
            </NativeText>
          );
        }
        if (span.italic) {
          return (
            <NativeText key={idx} variant={variant} italic>
              {span.text}
            </NativeText>
          );
        }
        if (span.code) {
          return (
            <NativeText
              key={idx}
              variant="code"
              color={palette.text}
              style={[styles.mdCode, { backgroundColor: palette.surfaceElevated }]}
            >
              {span.text}
            </NativeText>
          );
        }
        if (span.link) {
          return (
            <NativeText key={idx} variant={variant} color={palette.link} style={styles.mdLink}>
              {span.text}
            </NativeText>
          );
        }
        return span.text;
      })}
    </NativeText>
  );
}

function MarkdownPreview({
  title,
  chapo,
  content,
  imageUrl,
}: {
  title: string;
  chapo: string;
  content: string;
  imageUrl: string | null;
}) {
  const { palette } = useNativeTheme();
  const blocks = useMemo(() => parseMarkdownPreviewBlocks(content), [content]);

  return (
    <View style={styles.previewWrap}>
      {imageUrl ? (
        <Image
          source={{ uri: imageUrl }}
          style={[styles.previewCover, { borderColor: palette.border }]}
          contentFit="cover"
          accessibilityLabel={t('studio.cover_title', 'Image de couverture')}
        />
      ) : null}

      <NativeText variant="editorialHero" tone={title.trim() ? 'default' : 'tertiary'}>
        {title.trim() || t('studio.preview_untitled', 'Sans titre')}
      </NativeText>

      {chapo.trim() ? (
        <NativeText variant="editorialSubtitle" tone="secondary">
          {chapo.trim()}
        </NativeText>
      ) : null}

      <View style={[styles.previewDivider, { backgroundColor: palette.border }]} />

      {blocks.length === 0 ? (
        <NativeText variant="editorialBody" tone="tertiary">
          {t('studio.preview_empty', 'Aucun contenu à prévisualiser pour l’instant.')}
        </NativeText>
      ) : (
        <View style={styles.previewBlocks}>
          {blocks.map((block, index) => {
            if (block.type === 'heading') {
              const variant =
                block.level === 1
                  ? 'editorialHero'
                  : block.level === 2
                    ? 'editorialTitle'
                    : 'editorialSubtitle';
              return (
                <NativeText key={`md-h-${index}`} variant={variant} style={styles.mdHeading}>
                  {block.text}
                </NativeText>
              );
            }
            if (block.type === 'quote') {
              return (
                <View
                  key={`md-q-${index}`}
                  style={[styles.mdQuote, { borderLeftColor: palette.primary }]}
                >
                  <MarkdownInlineText text={block.text} variant="editorialQuote" italic />
                </View>
              );
            }
            if (block.type === 'list') {
              return (
                <View key={`md-l-${index}`} style={styles.mdList}>
                  {block.items.map((item, itemIdx) => (
                    <View key={`md-li-${index}-${itemIdx}`} style={styles.mdListItem}>
                      <NativeText variant="editorialBody" tone="brand">
                        •
                      </NativeText>
                      <View style={styles.flex}>
                        <MarkdownInlineText text={item} />
                      </View>
                    </View>
                  ))}
                </View>
              );
            }
            if (block.type === 'image') {
              return (
                <View key={`md-i-${index}`} style={styles.mdImageWrap}>
                  <Image
                    source={{ uri: block.url }}
                    style={[styles.mdImage, { borderColor: palette.border }]}
                    contentFit="cover"
                    accessibilityLabel={block.alt || t('studio.cover_title', 'Image')}
                  />
                  {block.alt ? (
                    <NativeText variant="caption" tone="secondary" align="center">
                      {block.alt}
                    </NativeText>
                  ) : null}
                </View>
              );
            }
            return <MarkdownInlineText key={`md-p-${index}`} text={block.text} />;
          })}
        </View>
      )}
    </View>
  );
}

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

  const toolbarItems: {
    key: string;
    label: string;
    icon: typeof Bold;
    onPress: () => void;
    loading?: boolean;
  }[] = [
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
            <View style={styles.editorStack}>
              <NativeTextField
                value={title}
                onChangeText={(value) => {
                  setTitle(value);
                  if (error) setError(null);
                }}
                placeholder={t('studio.field_title_placeholder', 'Titre de l’article…')}
                accessibilityLabel={t('studio.field_title', 'Titre')}
                multiline
                maxLength={300}
                editable={!busy}
                inputStyle={styles.titleInput}
              />

              <NativeTextField
                value={chapo}
                onChangeText={setChapo}
                placeholder={t('studio.field_chapo_placeholder', 'Chapô ou résumé (optionnel)…')}
                accessibilityLabel={t('studio.field_chapo', 'Chapô')}
                multiline
                maxLength={320}
                editable={!busy}
                inputStyle={[styles.chapoInput, { color: palette.textSecondary }]}
              />

              <NativeTextField
                value={content}
                onChangeText={setContent}
                onSelectionChange={handleSelectionChange}
                selection={forcedSelection}
                placeholder={t(
                  'studio.field_content_placeholder',
                  'Commencez à écrire votre article en Markdown…'
                )}
                accessibilityLabel={t('studio.field_content', 'Corps (Markdown)')}
                multiline
                editable={!busy}
                inputStyle={styles.bodyInput}
              />
            </View>
          )}
        </ScrollView>

        {/* ─── Barre d'outils Markdown en flux normal (jamais par-dessus le texte) ─── */}
        <View
          style={[
            styles.toolbar,
            {
              backgroundColor: palette.background,
              borderTopColor: palette.border,
              paddingBottom: Math.max(insets.bottom, 8),
            },
          ]}
        >
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="always"
            contentContainerStyle={styles.toolbarScroll}
            style={styles.flex}
          >
            {toolbarItems.map((item) => {
              const Icon = item.icon;
              return (
                <Pressable
                  key={item.key}
                  onPress={item.onPress}
                  disabled={busy || item.loading}
                  hitSlop={4}
                  accessibilityRole="button"
                  accessibilityLabel={item.label}
                  style={({ pressed }) => [styles.toolBtn, pressed ? styles.pressed : null]}
                >
                  {item.loading ? (
                    <NativeSpinner size="small" color={palette.primary} />
                  ) : (
                    <Icon size={19} color={palette.textSecondary} strokeWidth={1.9} />
                  )}
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={[styles.toolbarDivider, { backgroundColor: palette.border }]} />

          <Pressable
            onPress={() => {
              playHaptic('Selection');
              setPreviewMode((prev) => !prev);
            }}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel={
              previewMode
                ? t('studio.action_edit_mode', 'Revenir à l’écriture')
                : t('studio.action_preview_mode', 'Aperçu')
            }
            style={({ pressed }) => [
              styles.previewToggle,
              {
                backgroundColor: previewMode ? palette.primarySoft : palette.surfaceElevated,
                borderColor: previewMode ? palette.primary : palette.border,
              },
              pressed ? styles.pressed : null,
            ]}
          >
            {previewMode ? (
              <Pencil size={15} color={palette.primary} strokeWidth={2.1} />
            ) : (
              <Eye size={15} color={palette.text} strokeWidth={2} />
            )}
            <NativeText
              variant="caption"
              color={previewMode ? palette.primary : palette.text}
              style={styles.previewToggleLabel}
            >
              {previewMode
                ? t('studio.write_short', 'Écrire')
                : t('studio.preview_short', 'Aperçu')}
            </NativeText>
          </Pressable>
        </View>
      </NativeKeyboardAvoidingView>

      {/* ─── Sheet « Paramètres & Publication » ─── */}
      <NativeSheet
        visible={publishSheetOpen}
        title={t('studio.publish_sheet_title', 'Paramètres & publication')}
        onClose={() => setPublishSheetOpen(false)}
        bottomInset={insets.bottom}
        cancelLabel={t('common.cancel', 'Annuler')}
        closeAccessibilityLabel={t('common.close', 'Fermer')}
      >
        <View style={styles.sheetBody}>
          {/* Statut courant */}
          <View style={styles.sheetStatusRow}>
            <NativeBadge label={statusLabel} tone={statusTone} />
            {meta.published && meta.hasUnpublishedChanges ? (
              <NativeBadge
                label={t('studio.pending_changes', 'Brouillon non publié')}
                tone="info"
              />
            ) : null}
            {localDraftRestored ? (
              <Pressable
                onPress={() => void ignoreLocalDraft()}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={t(
                  'studio.local_draft_ignore_aria',
                  'Ignorer le brouillon local et recharger la version serveur'
                )}
              >
                <NativeText variant="caption" tone="brand">
                  {t('studio.local_draft_ignore_short', 'Ignorer local')}
                </NativeText>
              </Pressable>
            ) : null}
          </View>

          {/* Espace cible (Personnel / Média) */}
          {workspaces.length > 1 ? (
            <View style={styles.sheetSection}>
              <NativeText variant="footnoteStrong" tone="secondary">
                {t('studio.workspace_title', 'Espace de publication')}
              </NativeText>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                {workspaces.map((ws) => {
                  const selected = ws.id === selectedWorkspace?.id;
                  const baseLabel =
                    ws.type === 'PERSONAL'
                      ? t('studio.workspace_personal', 'Personnel')
                      : ws.name || ws.slug || t('studio.workspace_media_short', 'Média');
                  const label =
                    ws.type === 'MEDIA' && ws.role
                      ? `${baseLabel} · ${workspaceRoleLabel(ws.role)}`
                      : baseLabel;
                  return (
                    <NativeFilterChip
                      key={ws.id}
                      label={label}
                      selected={selected}
                      tone="brand"
                      disabled={busy || !isNew}
                      icon={
                        <NativeAvatar
                          size="2xs"
                          user={workspaceUser(ws, me?.name ?? undefined)}
                          type={ws.type}
                        />
                      }
                      onPress={() => {
                        if (!isNew) return;
                        playHaptic('Selection');
                        selectWorkspace(ws.id);
                      }}
                    />
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          {/* Couverture 16:9 */}
          <View style={styles.sheetSection}>
            <NativeText variant="footnoteStrong" tone="secondary">
              {t('studio.cover_title', 'Couverture 16:9')}
            </NativeText>
            {imageUrl ? (
              <View style={styles.sheetCoverFrame}>
                <Image
                  source={{ uri: imageUrl }}
                  style={[styles.sheetCover, { borderColor: palette.border }]}
                  contentFit="cover"
                />
                <Pressable
                  onPress={() => {
                    playHaptic('Light');
                    setImageUrl(null);
                    setCoverUrlInput('');
                  }}
                  hitSlop={8}
                  disabled={busy || uploadingCover}
                  accessibilityRole="button"
                  accessibilityLabel={t('studio.cover_remove', 'Retirer l’image')}
                  style={[styles.coverRemoveBtn, { backgroundColor: palette.mediaScrim }]}
                >
                  <X size={16} color={palette.onMedia} strokeWidth={2.4} />
                </Pressable>
              </View>
            ) : null}
            <View style={styles.coverControls}>
              <NativeButton
                label={
                  imageUrl
                    ? t('studio.cover_change', 'Changer l’image')
                    : t('studio.cover_pick', 'Choisir une image')
                }
                variant="secondary"
                size="sm"
                loading={uploadingCover}
                disabled={busy}
                onPress={() => void pickCover()}
              />
            </View>
            <NativeTextField
              value={coverUrlInput}
              onChangeText={(value) => {
                setCoverUrlInput(value);
                const trimmed = value.trim();
                if (!trimmed) {
                  setImageUrl(null);
                } else if (/^https?:\/\//i.test(trimmed)) {
                  setImageUrl(trimmed);
                }
              }}
              placeholder={t('studio.cover_url_placeholder', 'Ou coller une URL https://…')}
              accessibilityLabel={t('studio.cover_url_label', 'URL de la couverture')}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              editable={!busy}
            />
          </View>

          {/* Catégorie (NativeFilterChip) */}
          <View style={styles.sheetSection}>
            <View style={styles.sectionHeaderRow}>
              <NativeText variant="footnoteStrong" tone="secondary">
                {t('studio.field_category', 'Catégorie')}
              </NativeText>
              <Pressable
                onPress={() => {
                  setPublishSheetOpen(false);
                  router.push('/studio/categories' as Href);
                }}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={t('studio.manage_categories', 'Gérer les catégories')}
              >
                <NativeText variant="caption" tone="brand">
                  {t('studio.manage_short', 'Gérer')}
                </NativeText>
              </Pressable>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              <NativeFilterChip
                label={t('studio.category_default', 'Par défaut')}
                selected={!categoryId}
                disabled={busy}
                onPress={() => {
                  playHaptic('Selection');
                  setCategoryId(null);
                }}
              />
              {categories.map((category) => (
                <NativeFilterChip
                  key={category.id}
                  label={category.name}
                  selected={categoryId === category.id}
                  disabled={busy}
                  onPress={() => {
                    playHaptic('Selection');
                    setCategoryId(category.id);
                  }}
                />
              ))}
            </ScrollView>
          </View>

          {/* Options payant & programmation */}
          <View
            style={[
              styles.sheetToggleGroup,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
          >
            <NativeToggleRow
              label={t('studio.field_premium', 'Article payant / Premium')}
              description={t(
                'studio.field_premium_help',
                'Réservé aux abonnés payants après l’introduction.'
              )}
              value={isPremium}
              onValueChange={setIsPremium}
              disabled={busy}
            />
            {!meta.published ? (
              <>
                <View style={[styles.toggleDivider, { backgroundColor: palette.border }]} />
                <NativeToggleRow
                  label={t('studio.schedule_toggle', 'Programmer la publication')}
                  description={
                    meta.status === 'SCHEDULED' && meta.scheduledAt
                      ? formatScheduledLabel(meta.scheduledAt)
                      : t(
                          'studio.schedule_toggle_help',
                          'Choisir une date et une heure de parution.'
                        )
                  }
                  value={scheduleEnabled}
                  onValueChange={(next) => {
                    setScheduleEnabled(next);
                    if (next && !scheduleDate) {
                      applyScheduleDateObject(defaultFutureDate());
                    }
                  }}
                  disabled={busy}
                />
              </>
            ) : null}
          </View>

          {/* Sélecteur natif date & heure (zéro saisie AAAA-MM-JJ / HH:MM) */}
          {!meta.published && scheduleEnabled ? (
            <View style={styles.pickerSection}>
              <View style={styles.pickerRow}>
                <View style={styles.flex}>
                  <NativeDateTimePicker
                    label={t('studio.field_date', 'Date')}
                    mode="date"
                    value={selectedScheduleDate}
                    minimumDate={new Date()}
                    disabled={busy}
                    onChange={(picked) => {
                      const merged = new Date(selectedScheduleDate.getTime());
                      merged.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
                      applyScheduleDateObject(merged);
                    }}
                  />
                </View>
                <View style={styles.flex}>
                  <NativeDateTimePicker
                    label={t('studio.field_time', 'Heure')}
                    mode="time"
                    value={selectedScheduleDate}
                    is24Hour
                    disabled={busy}
                    onChange={(picked) => {
                      const merged = new Date(selectedScheduleDate.getTime());
                      merged.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
                      applyScheduleDateObject(merged);
                    }}
                  />
                </View>
              </View>
              <View style={styles.scheduleSummary}>
                <Calendar size={14} color={palette.textSecondary} strokeWidth={1.9} />
                <NativeText variant="caption" tone="secondary" tabularNums>
                  {formatScheduledLabel(selectedScheduleDate)}
                </NativeText>
              </View>
            </View>
          ) : null}

          {/* CTAs principaux */}
          <View style={styles.sheetActions}>
            {meta.published ? (
              <>
                <NativeButton
                  label={t('studio.action_update_live', 'Mettre à jour l’article en ligne')}
                  variant="primary"
                  fullWidth
                  loading={publishing}
                  disabled={busy}
                  onPress={() => void publishArticle(false)}
                />
                <NativeButton
                  label={t('studio.action_save_draft', 'Enregistrer en brouillon')}
                  variant="secondary"
                  fullWidth
                  loading={saving}
                  disabled={busy}
                  onPress={() => void handleSaveDraft()}
                />
                {meta.hasUnpublishedChanges ? (
                  <NativeButton
                    label={t('studio.action_discard', 'Abandonner les modifications')}
                    variant="outline"
                    fullWidth
                    loading={discarding}
                    disabled={busy}
                    onPress={confirmDiscardDraft}
                  />
                ) : null}
                <NativeButton
                  label={t('studio.action_unpublish', 'Dépublier')}
                  variant="outline"
                  fullWidth
                  loading={unpublishing}
                  disabled={busy}
                  onPress={confirmUnpublish}
                />
              </>
            ) : (
              <>
                {scheduleEnabled ? (
                  <NativeButton
                    label={
                      meta.status === 'SCHEDULED'
                        ? t('studio.action_reschedule', 'Reprogrammer')
                        : t('studio.action_schedule', 'Programmer')
                    }
                    variant="primary"
                    fullWidth
                    loading={scheduling}
                    disabled={busy}
                    onPress={() => void handleSchedule()}
                  />
                ) : (
                  <NativeButton
                    label={t('studio.action_publish_now', 'Publier maintenant')}
                    variant="primary"
                    fullWidth
                    loading={publishing}
                    disabled={busy}
                    onPress={() => void publishArticle(true)}
                  />
                )}
                <NativeButton
                  label={t('studio.action_save_draft', 'Enregistrer le brouillon')}
                  variant="secondary"
                  fullWidth
                  loading={saving}
                  disabled={busy}
                  onPress={() => void handleSaveDraft()}
                />
                {meta.status === 'SCHEDULED' ? (
                  <NativeButton
                    label={t('studio.action_cancel_schedule', 'Annuler la programmation')}
                    variant="outline"
                    fullWidth
                    loading={scheduling}
                    disabled={busy}
                    onPress={() => void handleCancelSchedule()}
                  />
                ) : null}
              </>
            )}

            {!isNew ? (
              <NativeButton
                label={t('studio.action_delete', 'Supprimer l’article')}
                variant="destructive"
                size="sm"
                fullWidth
                loading={deleting}
                disabled={busy}
                onPress={confirmDelete}
              />
            ) : null}
          </View>
        </View>
      </NativeSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  pressed: {
    opacity: 0.68,
  },
  headerCenter: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  headerCenterWithCta: {
    paddingRight: 52,
  },
  autosaveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 15,
  },
  headerCtaAnchor: {
    position: 'absolute',
    right: 0,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  guardBody: {
    flex: 1,
    paddingHorizontal: NATIVE_SPACING.md,
    justifyContent: 'center',
  },
  canvas: {
    paddingHorizontal: NATIVE_SPACING.md,
    gap: NATIVE_SPACING.md,
  },
  editorStack: {
    gap: NATIVE_SPACING.gutter,
  },
  titleInput: {
    fontFamily: EDITORIAL_TITLE_FONT,
    fontSize: 27,
    lineHeight: 33,
    letterSpacing: -0.35,
    minHeight: 54,
    textAlignVertical: 'top',
  },
  chapoInput: {
    fontFamily: EDITORIAL_SUBTITLE_FONT,
    fontSize: 16.5,
    lineHeight: 23,
    minHeight: 48,
    textAlignVertical: 'top',
  },
  bodyInput: {
    fontSize: 16,
    lineHeight: 25,
    minHeight: 300,
    textAlignVertical: 'top',
  },
  previewWrap: {
    gap: NATIVE_SPACING.gutter,
    paddingTop: NATIVE_SPACING.xs,
  },
  previewCover: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: NATIVE_RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  previewDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: NATIVE_SPACING.xs,
  },
  previewBlocks: {
    gap: NATIVE_SPACING.gutter,
  },
  mdHeading: {
    marginTop: NATIVE_SPACING.xs,
  },
  mdBold: {
    fontFamily: EDITORIAL_TITLE_FONT,
  },
  mdCode: {
    paddingHorizontal: 4,
    borderRadius: 4,
  },
  mdLink: {
    textDecorationLine: 'underline',
  },
  mdQuote: {
    borderLeftWidth: 3,
    paddingLeft: NATIVE_SPACING.gutter,
    paddingVertical: 2,
  },
  mdList: {
    gap: 6,
  },
  mdListItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  mdImageWrap: {
    gap: 6,
  },
  mdImage: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: NATIVE_RADII.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: NATIVE_SPACING.sm,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  toolbarScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  toolBtn: {
    width: 38,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolbarDivider: {
    width: StyleSheet.hairlineWidth,
    height: 22,
  },
  previewToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: NATIVE_RADII.pill,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    flexShrink: 0,
  },
  previewToggleLabel: {
    fontWeight: '600',
  },
  sheetBody: {
    gap: NATIVE_SPACING.md,
    paddingBottom: NATIVE_SPACING.sm,
  },
  sheetStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: NATIVE_SPACING.sm,
  },
  sheetSection: {
    gap: NATIVE_SPACING.sm,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  chipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.sm,
  },
  sheetCoverFrame: {
    position: 'relative',
    borderRadius: NATIVE_RADII.md,
    overflow: 'hidden',
  },
  sheetCover: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: NATIVE_RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  coverRemoveBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.sm,
  },
  sheetToggleGroup: {
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  toggleDivider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 14,
  },
  pickerSection: {
    gap: NATIVE_SPACING.sm,
  },
  pickerRow: {
    flexDirection: 'row',
    gap: NATIVE_SPACING.sm,
  },
  scheduleSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sheetActions: {
    gap: NATIVE_SPACING.sm,
    paddingTop: NATIVE_SPACING.xs,
  },
});
