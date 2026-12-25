// =====================================================================
// ✍️ Studio mobile — Éditeur d'article (brouillon, programmation, publication)
// =====================================================================
// Réutilise les endpoints et la validation du studio web :
//   POST /v1/articles · PATCH /v1/articles/{id} (contentFormat=markdown,
//   conversion HTML côté Go) · POST /v1/articles/{id}/schedule|unpublish|
//   discard-draft · DELETE /v1/articles/{id}
// Aucune logique éditoriale parallèle : le serveur valide titre, chapô
// (seoDescription), catégorie, image, programmation et droits média.
// =====================================================================

import type { StudioArticle, StudioArticleInput } from '@qoe/sdk/mobile';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  ActionSheet,
  NativeBadge,
  NativeButton,
  NativeCard,
  NativeEmptyState,
  NativeErrorState,
  NativeInlineMessage,
  NativeLoadingState,
  NativeScreen,
  NativeSelectRow,
  NativeText,
  NativeTextField,
  NativeToggleRow,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useStudioWorkspace } from '@/features/studio/studio-context';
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

function formatScheduled(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}/${date.getFullYear()} à ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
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

function parseFutureSchedule(
  dateValue: string,
  timeValue: string
): { iso: string | null; reason: 'missing' | 'invalid' | 'past' | null } {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue.trim());
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(timeValue.trim());
  if (!dateMatch || !timeMatch) return { iso: null, reason: 'missing' };
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hours = Number(timeMatch[1]);
  const minutes = Number(timeMatch[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hours > 23 || minutes > 59) {
    return { iso: null, reason: 'invalid' };
  }
  const date = new Date(year, month - 1, day, hours, minutes, 0, 0);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    date.getHours() !== hours ||
    date.getMinutes() !== minutes
  ) {
    return { iso: null, reason: 'invalid' };
  }
  if (date.getTime() <= Date.now()) return { iso: null, reason: 'past' };
  return { iso: date.toISOString(), reason: null };
}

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

export function ArticleEditorScreen({ articleId }: { articleId?: string }) {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const {
    publisherId,
    isCreator,
    isLoading: workspaceLoading,
    isError: workspaceError,
    refetch: refetchWorkspace,
  } = useStudioWorkspace();

  const isNew = !articleId;
  const [hydratedKey, setHydratedKey] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [chapo, setChapo] = useState('');
  const [content, setContent] = useState('');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [isPremium, setIsPremium] = useState(false);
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

  const [categoryOpen, setCategoryOpen] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [saving, setSaving] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [unpublishing, setUnpublishing] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = saving || scheduling || publishing || unpublishing || discarding || deleting;

  useFocusEffect(
    useCallback(() => {
      if (publisherId) {
        void queryClient.invalidateQueries({ queryKey: ['studio', 'categories', publisherId] });
      }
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
    setTitle(next.title ?? '');
    setChapo(next.seoDescription ?? '');
    setContent(next.content ?? '');
    setImageUrl(next.imageUrl ?? null);
    setCategoryId(next.categoryId ?? next.category?.id ?? null);
    setIsPremium(Boolean(next.isPremium));
    if (next.scheduledAt) {
      setScheduleDate(toDateInput(next.scheduledAt));
      setScheduleTime(toTimeInput(next.scheduledAt));
    } else {
      setScheduleDate('');
      setScheduleTime('');
    }
    setMeta(metaFromArticle(next));
    setHydratedKey(next.id);
  }

  useEffect(() => {
    if (!article) return;
    if (hydratedKey !== article.id) {
      applyArticleToForm(article);
      return;
    }
    setMeta(metaFromArticle(article));
  }, [article, hydratedKey]);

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
      setError(t('studio.error_title_required', 'Le titre de l’article est requis.'));
      return false;
    }
    return true;
  }

  async function persistDraft(): Promise<string | null> {
    if (!publisherId) return null;
    if (!validateTitle()) return null;
    setSaving(true);
    setError(null);
    try {
      if (article) {
        const res = await apiClient.updateArticle(article.id, buildPayload({ published: false }));
        if (!res.ok) throw new Error(res.error);
        const saved = res.data;
        await refreshAfterChange(article.id, saved && saved.id ? saved : undefined);
        return article.id;
      }
      const res = await apiClient.createArticle(
        buildPayload({ published: false, status: 'DRAFT' })
      );
      if (!res.ok) throw new Error(res.error);
      const created = res.data;
      if (!created?.id) throw new Error(t('studio.error_create', 'Création impossible.'));
      await queryClient.invalidateQueries({ queryKey: ['studio', 'articles', publisherId] });
      return created.id;
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('studio.error_save', 'Enregistrement impossible.')
      );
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
    const parsed = parseFutureSchedule(scheduleDate, scheduleTime);
    if (!parsed.iso) {
      setError(
        parsed.reason === 'past'
          ? t('studio.error_schedule_past', 'La date de parution doit être dans le futur.')
          : t('studio.error_schedule_invalid', 'Date (AAAA-MM-JJ) ou heure (HH:MM) invalide.')
      );
      return;
    }
    setScheduling(true);
    try {
      const id = await persistDraft();
      if (!id) return;
      const res = await apiClient.scheduleArticle(id, parsed.iso);
      if (!res.ok) throw new Error(res.error);
      await refreshAfterChange(id);
      setMeta((prev) => ({
        ...prev,
        published: false,
        status: 'SCHEDULED',
        scheduledAt: parsed.iso,
        hasUnpublishedChanges: false,
      }));
      playHaptic('Success');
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
        id = await persistDraft();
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
      await refreshAfterChange(id, saved && saved.id ? saved : undefined);
      setMeta((prev) => ({
        ...prev,
        published: true,
        status: 'PUBLISHED',
        scheduledAt: null,
        hasUnpublishedChanges: false,
      }));
      playHaptic('Success');
      Toast.show(
        publishNow
          ? t('studio.published_ok', 'Article publié.')
          : t('studio.updated_live_ok', 'Article en ligne mis à jour.'),
        'success'
      );
      if (isNew) router.replace(`/studio/articles/${id}` as Href);
    } catch (err) {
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
      setScheduleDate('');
      setScheduleTime('');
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
        setHydratedKey(null);
        await refreshAfterChange(article.id);
      }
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
      await queryClient.invalidateQueries({ queryKey: ['studio', 'articles', publisherId] });
      Toast.show(t('studio.deleted_ok', 'Article supprimé.'), 'success');
      router.back();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('studio.error_delete', 'Suppression impossible.')
      );
    } finally {
      setDeleting(false);
    }
  }

  async function pickCover() {
    if (uploadingCover) return;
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
      playHaptic('Success');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('studio.error_cover', 'Envoi de l’image impossible.')
      );
    } finally {
      setUploadingCover(false);
    }
  }

  const categories = categoriesQuery.data ?? [];
  const selectedCategory = categories.find((category) => category.id === categoryId);

  const statusBadge = meta.published
    ? { label: t('studio.status_published', 'Publié'), tone: 'success' as const }
    : meta.status === 'SCHEDULED'
      ? { label: t('studio.status_scheduled', 'Programmé'), tone: 'warning' as const }
      : meta.status === 'SUBMITTED'
        ? { label: t('studio.status_submitted', 'En relecture'), tone: 'info' as const }
        : { label: t('studio.status_draft', 'Brouillon'), tone: 'neutral' as const };

  const headerTitle = isNew
    ? t('studio.new_article', 'Nouvel article')
    : t('studio.edit_article', 'Modifier l’article');

  const screen = (children: ReactNode) => (
    <View style={[styles.screen, { backgroundColor: palette.background }]}>
      <CustomSubHeader title={headerTitle} subtitle={article?.title || undefined} />
      <NativeScreen
        scroll
        edges={['bottom']}
        padded
        contentContainerStyle={styles.content}
        scrollProps={{ keyboardShouldPersistTaps: 'handled' }}
      >
        {children}
      </NativeScreen>
    </View>
  );

  if (workspaceLoading) {
    return screen(<NativeLoadingState label={t('studio.loading', 'Chargement du studio…')} />);
  }
  if (workspaceError) {
    return screen(
      <NativeErrorState
        message={t('studio.error_workspace', 'Impossible de charger votre espace créateur.')}
        onRetry={refetchWorkspace}
        retryLabel={t('common.retry', 'Réessayer')}
      />
    );
  }
  if (!publisherId) {
    return screen(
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
    return screen(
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
    return screen(
      <NativeLoadingState label={t('studio.loading_article', 'Chargement de l’article…')} />
    );
  }
  if (!isNew && (articleQuery.isError || !article)) {
    return screen(
      <NativeErrorState
        message={t('studio.error_article', 'Impossible de charger cet article.')}
        onRetry={() => void articleQuery.refetch()}
        retryLabel={t('common.retry', 'Réessayer')}
      />
    );
  }

  return screen(
    <>
      {error ? <NativeInlineMessage message={error} tone="danger" /> : null}
      {meta.published && meta.hasUnpublishedChanges ? (
        <NativeBadge
          label={t('studio.pending_changes', 'Modifications en brouillon non publiées')}
          tone="info"
        />
      ) : null}
      <NativeBadge label={statusBadge.label} tone={statusBadge.tone} />

      <NativeCard variant="outlined" padding="md" style={styles.card}>
        <NativeTextField
          label={t('studio.field_title', 'Titre')}
          value={title}
          onChangeText={setTitle}
          placeholder={t('studio.field_title_placeholder', 'Titre de l’article')}
          maxLength={300}
          editable={!busy}
        />
        <NativeTextField
          label={t('studio.field_chapo', 'Chapô')}
          description={t(
            'studio.field_chapo_help',
            'Résumé affiché sous le titre et utilisé en description SEO (320 caractères max).'
          )}
          value={chapo}
          onChangeText={setChapo}
          placeholder={t(
            'studio.field_chapo_placeholder',
            'Quelques phrases pour présenter l’article'
          )}
          multiline
          maxLength={320}
          editable={!busy}
        />
        <NativeTextField
          label={t('studio.field_content', 'Corps (Markdown)')}
          description={t(
            'studio.field_content_help',
            'Markdown accepté : titres, listes, gras, liens, citations. Le serveur le convertit en HTML.'
          )}
          value={content}
          onChangeText={setContent}
          placeholder={t('studio.field_content_placeholder', 'Écrivez votre article en Markdown…')}
          multiline
          editable={!busy}
          inputStyle={styles.bodyInput}
        />
      </NativeCard>

      <NativeCard variant="outlined" padding="md" style={styles.card}>
        <NativeText variant="callout">{t('studio.cover_title', 'Image de couverture')}</NativeText>
        {imageUrl ? (
          <Image source={{ uri: imageUrl }} style={styles.cover} contentFit="cover" />
        ) : (
          <NativeInlineMessage message={t('studio.cover_none', 'Aucune image de couverture.')} />
        )}
        <View style={styles.row}>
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
          {imageUrl ? (
            <NativeButton
              label={t('studio.cover_remove', 'Retirer')}
              variant="ghost"
              size="sm"
              disabled={busy || uploadingCover}
              onPress={() => setImageUrl(null)}
            />
          ) : null}
        </View>
      </NativeCard>

      <NativeCard variant="outlined" padding="none" style={styles.card}>
        <NativeSelectRow
          label={t('studio.field_category', 'Catégorie')}
          description={t('studio.field_category_help', 'Catégorie de publication de l’article.')}
          valueLabel={
            selectedCategory?.name ?? t('studio.category_default', 'Catégorie par défaut')
          }
          onPress={() => setCategoryOpen(true)}
          disabled={busy}
        />
        <View style={styles.row}>
          <NativeButton
            label={t('studio.manage_categories', 'Gérer les catégories')}
            variant="ghost"
            size="sm"
            disabled={busy}
            onPress={() => router.push('/studio/categories' as Href)}
          />
        </View>
        <NativeToggleRow
          label={t('studio.field_premium', 'Article réservé aux abonnés payants')}
          description={t(
            'studio.field_premium_help',
            'Le contenu reste tronqué pour les lecteurs non abonnés.'
          )}
          value={isPremium}
          onValueChange={setIsPremium}
          disabled={busy}
        />
      </NativeCard>

      <NativeCard variant="outlined" padding="md" style={styles.card}>
        <NativeText variant="callout">{t('studio.schedule_title', 'Date de parution')}</NativeText>
        {meta.published ? (
          <NativeInlineMessage
            message={t(
              'studio.schedule_published_help',
              'Article en ligne. « Enregistrer » prépare un brouillon ; « Mettre à jour l’article en ligne » publie les modifications.'
            )}
          />
        ) : (
          <>
            {meta.status === 'SCHEDULED' && meta.scheduledAt ? (
              <NativeInlineMessage
                message={t('studio.schedule_current', 'Programmé pour le {date} (heure locale).', {
                  date: formatScheduled(meta.scheduledAt),
                })}
                tone="info"
              />
            ) : null}
            <View style={styles.row}>
              <View style={styles.dateField}>
                <NativeTextField
                  label={t('studio.field_date', 'Date')}
                  placeholder="AAAA-MM-JJ"
                  value={scheduleDate}
                  onChangeText={setScheduleDate}
                  keyboardType="numbers-and-punctuation"
                  editable={!busy}
                />
              </View>
              <View style={styles.timeField}>
                <NativeTextField
                  label={t('studio.field_time', 'Heure')}
                  placeholder="HH:MM"
                  value={scheduleTime}
                  onChangeText={setScheduleTime}
                  keyboardType="numbers-and-punctuation"
                  editable={!busy}
                />
              </View>
            </View>
            <NativeInlineMessage
              message={t(
                'studio.schedule_help',
                'Heure locale de l’appareil. La publication part automatiquement à cette date.'
              )}
            />
          </>
        )}
      </NativeCard>

      <View style={styles.actions}>
        {meta.published ? (
          <>
            <NativeButton
              label={t('studio.action_save_draft', 'Enregistrer en brouillon')}
              variant="secondary"
              fullWidth
              loading={saving}
              disabled={busy}
              onPress={() => void handleSaveDraft()}
            />
            <NativeButton
              label={t('studio.action_update_live', 'Mettre à jour l’article en ligne')}
              variant="primary"
              fullWidth
              loading={publishing}
              disabled={busy}
              onPress={() => void publishArticle(false)}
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
            <NativeButton
              label={t('studio.action_save_draft', 'Enregistrer le brouillon')}
              variant="secondary"
              fullWidth
              loading={saving}
              disabled={busy}
              onPress={() => void handleSaveDraft()}
            />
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
            <NativeButton
              label={t('studio.action_publish_now', 'Publier maintenant')}
              variant="primary"
              fullWidth
              loading={publishing}
              disabled={busy}
              onPress={() => void publishArticle(true)}
            />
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

      <ActionSheet
        visible={categoryOpen}
        title={t('studio.field_category', 'Catégorie')}
        onClose={() => setCategoryOpen(false)}
        showCancel
        groups={[
          {
            items: [
              {
                key: 'default',
                label: t('studio.category_default', 'Catégorie par défaut'),
                onPress: () => {
                  setCategoryId(null);
                  setCategoryOpen(false);
                },
              },
              ...categories.map((category) => ({
                key: category.id,
                label: category.name,
                onPress: () => {
                  setCategoryId(category.id);
                  setCategoryOpen(false);
                },
              })),
            ],
          },
        ]}
      />
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    paddingTop: 115,
    paddingBottom: 64,
    gap: Spacing.md,
  },
  card: { gap: Spacing.md },
  bodyInput: { minHeight: 220, textAlignVertical: 'top' },
  cover: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flexWrap: 'wrap',
  },
  dateField: { flex: 1, minWidth: 140 },
  timeField: { width: 110 },
  actions: { gap: Spacing.sm },
});
