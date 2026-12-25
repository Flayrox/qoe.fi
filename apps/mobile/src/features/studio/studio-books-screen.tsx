// =====================================================================
// 📚 StudioBooksScreen — Compiler ses articles en livre EPUB 3
// =====================================================================
// Sélection multi-articles parmi les articles publiés du workspace actif
// (max 80, ordre réorganisable haut/bas), métadonnées du livre, appel
// `POST /v1/creator/books/compile`, puis sauvegarde/partage natif
// (`expo-file-system` + `expo-sharing`) ou téléchargement Blob sur Web.
// =====================================================================

import type { StudioArticle } from '@qoe/sdk/mobile';
import { useQuery } from '@tanstack/react-query';
import { File, Paths } from 'expo-file-system';
import { router, type Href } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { ArrowDown, ArrowUp, BookOpen, Check, Download, FileText, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { formatStudioRelative } from './studio-format';
import { StudioScreenShell } from './studio-shell';
import {
  NATIVE_RADII,
  NativeBadge,
  NativeButton,
  NativeEmptyState,
  NativeErrorState,
  NativeFilterChip,
  NativeInlineMessage,
  NativeLoadingState,
  NativeText,
  NativeTextField,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

const MAX_CHAPTERS = 80;

const BOOK_LANGUAGES: readonly { code: string; label: string }[] = [
  { code: 'fr', label: 'Français' },
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Español' },
  { code: 'de', label: 'Deutsch' },
  { code: 'it', label: 'Italiano' },
  { code: 'pt', label: 'Português' },
];

function sanitizeFilename(input: string): string {
  const cleaned = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!cleaned) return 'livre.epub';
  return cleaned.endsWith('.epub') ? cleaned : `${cleaned}.epub`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

export function StudioBooksScreen() {
  const { palette } = useNativeTheme();
  const {
    me,
    publisherId,
    workspaceType,
    selectedWorkspace,
    isCreator,
    isLoading: workspaceLoading,
    refetch: refetchWorkspace,
  } = useStudioWorkspace();

  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [author, setAuthor] = useState('');
  const [language, setLanguage] = useState('fr');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [compiling, setCompiling] = useState(false);
  const [compileError, setCompileError] = useState<string | null>(null);
  const [lastExport, setLastExport] = useState<{ filename: string; bytes: number } | null>(null);

  const articlesQuery = useQuery({
    queryKey: ['studio', 'books', 'articles', publisherId, workspaceType],
    enabled: isCreator && Boolean(publisherId),
    queryFn: async () => {
      const res = await apiClient.listStudioArticles({
        publisherId: publisherId!,
        workspaceType,
      });
      if (!res.ok) throw new Error(res.error);
      const list = Array.isArray(res.data) ? res.data : [];
      return list.filter((article) => article.published);
    },
  });

  const publishedArticles = useMemo(() => articlesQuery.data ?? [], [articlesQuery.data]);
  const articleById = useMemo(() => {
    const map = new Map<string, StudioArticle>();
    for (const article of publishedArticles) {
      map.set(article.id, article);
    }
    return map;
  }, [publishedArticles]);

  const validSelectedIds = useMemo(
    () => selectedIds.filter((id) => articleById.has(id)),
    [articleById, selectedIds]
  );

  const filteredArticles = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return publishedArticles;
    return publishedArticles.filter((article) =>
      (article.title || '').toLowerCase().includes(needle)
    );
  }, [publishedArticles, search]);

  const defaultAuthor = selectedWorkspace?.name || me?.name || me?.username || '';

  function toggleArticle(articleId: string) {
    setCompileError(null);
    setSelectedIds((prev) => {
      if (prev.includes(articleId)) {
        playHaptic('Selection');
        return prev.filter((id) => id !== articleId);
      }
      if (prev.length >= MAX_CHAPTERS) {
        playHaptic('Warning');
        Toast.show(
          t('studio.books_max_reached', 'Maximum {max} chapitres par livre.', {
            max: MAX_CHAPTERS,
          }),
          'error'
        );
        return prev;
      }
      playHaptic('Selection');
      return [...prev, articleId];
    });
  }

  function moveChapter(index: number, direction: -1 | 1) {
    const target = index + direction;
    setSelectedIds((prev) => {
      const current = prev.filter((id) => articleById.has(id));
      if (target < 0 || target >= current.length) return prev;
      const next = [...current];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      playHaptic('Light');
      return next;
    });
  }

  function selectAllVisible() {
    playHaptic('Selection');
    setCompileError(null);
    setSelectedIds(filteredArticles.slice(0, MAX_CHAPTERS).map((article) => article.id));
  }

  function clearSelection() {
    playHaptic('Light');
    setCompileError(null);
    setSelectedIds([]);
  }

  async function handleCompile() {
    if (compiling) return;
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setCompileError(t('studio.books_title_required', 'Donnez un titre à votre livre.'));
      playHaptic('Error');
      return;
    }
    if (validSelectedIds.length === 0) {
      setCompileError(
        t('studio.books_chapters_required', 'Sélectionnez au moins un article publié.')
      );
      playHaptic('Error');
      return;
    }

    setCompiling(true);
    setCompileError(null);
    try {
      const compiledTitle = subtitle.trim() ? `${cleanTitle} — ${subtitle.trim()}` : cleanTitle;
      const res = await apiClient.compileBook({
        title: compiledTitle,
        author: author.trim() || defaultAuthor || undefined,
        articleIds: validSelectedIds,
      });
      if (!res.ok) throw new Error(res.error);

      const bytes = new Uint8Array(res.data.data);
      const mimeType = res.data.contentType || 'application/epub+zip';
      const baseFilename = res.data.filename || `${cleanTitle}-${language}.epub`;
      const filename = sanitizeFilename(baseFilename);

      if (Platform.OS === 'web') {
        const blob = new Blob([bytes], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(url);
      } else {
        const file = new File(Paths.cache, filename);
        file.write(bytes);
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(file.uri, {
            mimeType,
            dialogTitle: cleanTitle,
          });
        } else {
          Toast.show(
            t('studio.books_share_unsupported', 'Partage non disponible sur cet appareil.'),
            'error'
          );
          return;
        }
      }

      setLastExport({ filename, bytes: bytes.byteLength });
      playHaptic('Success');
      Toast.show(
        t('studio.books_compiled_toast', 'Livre EPUB prêt ({size}).', {
          size: formatFileSize(bytes.byteLength),
        }),
        'success'
      );
    } catch (err) {
      playHaptic('Error');
      const message =
        err instanceof Error
          ? err.message
          : t('studio.books_compile_error', 'Impossible de compiler le livre EPUB.');
      setCompileError(message);
      Toast.show(message, 'error');
    } finally {
      setCompiling(false);
    }
  }

  const screen = (body: React.ReactNode) => (
    <StudioScreenShell
      title={t('studio.books_title', 'Livres EPUB')}
      useWorkspacePill
      backTo="/studio"
    >
      {body}
    </StudioScreenShell>
  );

  if (workspaceLoading) {
    return screen(<NativeLoadingState label={t('studio.loading', 'Chargement…')} />);
  }

  if (!isCreator) {
    return screen(
      <NativeEmptyState
        icon={<BookOpen size={28} color={palette.textSecondary} strokeWidth={1.85} />}
        title={t('studio.not_creator_title', 'Espace créateur requis')}
        message={t(
          'studio.books_not_creator_desc',
          'Activez votre espace créateur pour compiler vos articles en EPUB.'
        )}
        action={{ label: t('common.retry', 'Réessayer'), onPress: refetchWorkspace }}
      />
    );
  }

  return screen(
    <>
      <View
        style={[
          styles.metaCard,
          { backgroundColor: palette.creatorSurface, borderColor: palette.creatorBorder },
        ]}
      >
        <View style={styles.metaHeader}>
          <BookOpen size={18} color={palette.primary} strokeWidth={2} />
          <NativeText variant="bodyStrong">
            {t('studio.books_meta_section', 'Métadonnées du livre')}
          </NativeText>
        </View>

        <NativeTextField
          label={t('studio.books_title_label', 'Titre')}
          value={title}
          onChangeText={(value) => {
            setTitle(value);
            if (compileError) setCompileError(null);
          }}
          placeholder={t('studio.books_title_placeholder', 'Ex. Chroniques de l’année')}
          maxLength={120}
        />

        <NativeTextField
          label={t('studio.books_subtitle_label', 'Sous-titre (optionnel)')}
          value={subtitle}
          onChangeText={setSubtitle}
          placeholder={t('studio.books_subtitle_placeholder', 'Ex. Sélection 2026')}
          maxLength={120}
        />

        <NativeTextField
          label={t('studio.books_author_label', 'Auteur')}
          value={author}
          onChangeText={setAuthor}
          placeholder={defaultAuthor || t('studio.books_author_placeholder', 'Nom de l’auteur')}
          maxLength={100}
        />

        <View style={styles.fieldGroup}>
          <NativeText variant="footnoteStrong" tone="secondary">
            {t('studio.books_language_label', 'Langue')}
          </NativeText>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsRow}
          >
            {BOOK_LANGUAGES.map((lang) => (
              <NativeFilterChip
                key={lang.code}
                label={lang.label}
                selected={language === lang.code}
                tone="monochrome"
                onPress={() => {
                  playHaptic('Selection');
                  setLanguage(lang.code);
                }}
              />
            ))}
          </ScrollView>
        </View>
      </View>

      {validSelectedIds.length > 0 ? (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <NativeText variant="overline" tone="secondary">
              {t('studio.books_chapters_order', 'Ordre des chapitres').toLocaleUpperCase()}
            </NativeText>
            <NativeBadge label={`${validSelectedIds.length}/${MAX_CHAPTERS}`} tone="brand" />
          </View>
          <View
            style={[
              styles.cardList,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
          >
            {validSelectedIds.map((articleId, index) => {
              const article = articleById.get(articleId);
              if (!article) return null;
              return (
                <View
                  key={article.id}
                  style={[
                    styles.chapterRow,
                    index > 0
                      ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.border }
                      : null,
                  ]}
                >
                  <View style={[styles.chapterIndex, { backgroundColor: palette.primarySoft }]}>
                    <NativeText
                      variant="caption"
                      color={palette.primary}
                      tabularNums
                      style={styles.chapterIndexText}
                    >
                      {String(index + 1).padStart(2, '0')}
                    </NativeText>
                  </View>
                  <NativeText variant="footnoteStrong" numberOfLines={2} style={styles.flex}>
                    {article.title || t('studio.untitled', 'Sans titre')}
                  </NativeText>
                  <View style={styles.reorderButtons}>
                    <Pressable
                      onPress={() => moveChapter(index, -1)}
                      disabled={index === 0}
                      accessibilityRole="button"
                      accessibilityLabel={t('studio.books_move_up', 'Monter le chapitre')}
                      style={({ pressed }) => [
                        styles.iconAction,
                        { backgroundColor: palette.surfaceElevated },
                        index === 0 ? styles.disabledAction : null,
                        pressed ? { opacity: 0.7 } : null,
                      ]}
                    >
                      <ArrowUp size={15} color={palette.text} strokeWidth={2} />
                    </Pressable>
                    <Pressable
                      onPress={() => moveChapter(index, 1)}
                      disabled={index === validSelectedIds.length - 1}
                      accessibilityRole="button"
                      accessibilityLabel={t('studio.books_move_down', 'Descendre le chapitre')}
                      style={({ pressed }) => [
                        styles.iconAction,
                        { backgroundColor: palette.surfaceElevated },
                        index === validSelectedIds.length - 1 ? styles.disabledAction : null,
                        pressed ? { opacity: 0.7 } : null,
                      ]}
                    >
                      <ArrowDown size={15} color={palette.text} strokeWidth={2} />
                    </Pressable>
                    <Pressable
                      onPress={() => toggleArticle(article.id)}
                      accessibilityRole="button"
                      accessibilityLabel={t('studio.books_remove_chapter', 'Retirer le chapitre')}
                      style={({ pressed }) => [
                        styles.iconAction,
                        { backgroundColor: palette.surfaceElevated },
                        pressed ? { opacity: 0.7 } : null,
                      ]}
                    >
                      <X size={15} color={palette.textSecondary} strokeWidth={2} />
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      ) : null}

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <NativeText variant="overline" tone="secondary">
            {t('studio.books_published_articles', 'Articles publiés').toLocaleUpperCase()}
          </NativeText>
          {publishedArticles.length > 0 ? (
            <View style={styles.bulkActions}>
              <Pressable onPress={selectAllVisible} hitSlop={8}>
                <NativeText variant="caption" color={palette.primary}>
                  {t('studio.books_select_all', 'Tout choisir')}
                </NativeText>
              </Pressable>
              {validSelectedIds.length > 0 ? (
                <Pressable onPress={clearSelection} hitSlop={8}>
                  <NativeText variant="caption" tone="secondary">
                    {t('studio.books_clear', 'Effacer')}
                  </NativeText>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>

        {publishedArticles.length > 5 ? (
          <NativeTextField
            value={search}
            onChangeText={setSearch}
            placeholder={t('studio.books_search_placeholder', 'Filtrer par titre…')}
            accessibilityLabel={t('studio.books_search_placeholder', 'Filtrer par titre…')}
            clearButtonMode="while-editing"
          />
        ) : null}

        {articlesQuery.isPending ? (
          <NativeLoadingState label={t('studio.loading_articles', 'Chargement des articles…')} />
        ) : articlesQuery.isError ? (
          <NativeErrorState
            message={t('studio.error_articles', 'Impossible de charger vos articles.')}
            onRetry={() => void articlesQuery.refetch()}
            retryLabel={t('common.retry', 'Réessayer')}
          />
        ) : publishedArticles.length === 0 ? (
          <NativeEmptyState
            icon={<FileText size={28} color={palette.textSecondary} strokeWidth={1.85} />}
            title={t('studio.books_empty_title', 'Aucun article publié')}
            message={t(
              'studio.books_empty_message',
              'Publiez au moins un article pour pouvoir compiler votre premier livre EPUB.'
            )}
            action={{
              label: t('studio.new_article', 'Nouvel article'),
              onPress: () => router.push('/studio/articles/new' as Href),
            }}
          />
        ) : filteredArticles.length === 0 ? (
          <NativeEmptyState
            compact
            title={t('studio.books_no_match_title', 'Aucun résultat')}
            message={t(
              'studio.books_no_match_message',
              'Aucun article ne correspond à votre filtre.'
            )}
          />
        ) : (
          <View
            style={[
              styles.cardList,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
          >
            {filteredArticles.map((article, index) => {
              const selectedIdx = validSelectedIds.indexOf(article.id);
              const selected = selectedIdx >= 0;
              return (
                <Pressable
                  key={article.id}
                  onPress={() => toggleArticle(article.id)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: selected }}
                  style={({ pressed }) => [
                    styles.articleRow,
                    index > 0
                      ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.border }
                      : null,
                    pressed ? { backgroundColor: palette.surfaceSelected } : null,
                  ]}
                >
                  <View
                    style={[
                      styles.checkbox,
                      {
                        backgroundColor: selected ? palette.primary : 'transparent',
                        borderColor: selected ? palette.primary : palette.borderStrong,
                      },
                    ]}
                  >
                    {selected ? (
                      <Check size={13} color={palette.onPrimary} strokeWidth={2.8} />
                    ) : null}
                  </View>
                  <View style={styles.articleInfo}>
                    <NativeText variant="callout" numberOfLines={2}>
                      {article.title || t('studio.untitled', 'Sans titre')}
                    </NativeText>
                    <NativeText variant="caption" tone="tertiary" tabularNums>
                      {article.updatedAt || article.createdAt
                        ? formatStudioRelative(article.updatedAt || article.createdAt)
                        : t('studio.status_published', 'Publié')}
                    </NativeText>
                  </View>
                  {selected ? <NativeBadge label={`#${selectedIdx + 1}`} tone="brand" /> : null}
                </Pressable>
              );
            })}
          </View>
        )}
      </View>

      {compileError ? <NativeInlineMessage message={compileError} tone="danger" /> : null}

      {lastExport ? (
        <View
          style={[
            styles.exportSummary,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <Check size={16} color={palette.success} strokeWidth={2.4} />
          <NativeText variant="footnote" numberOfLines={1} style={styles.flex}>
            {lastExport.filename}
          </NativeText>
          <NativeText variant="caption" tone="secondary" tabularNums>
            {formatFileSize(lastExport.bytes)}
          </NativeText>
        </View>
      ) : null}

      <NativeButton
        label={
          compiling
            ? t('studio.books_compiling', 'Compilation en cours…')
            : validSelectedIds.length > 0
              ? t('studio.books_compile_count', 'Compiler l’EPUB ({count})', {
                  count: validSelectedIds.length,
                })
              : t('studio.books_compile', 'Compiler l’EPUB')
        }
        variant="primary"
        loading={compiling}
        disabled={compiling || validSelectedIds.length === 0}
        icon={
          compiling ? undefined : <Download size={17} color={palette.onPrimary} strokeWidth={2.2} />
        }
        onPress={() => void handleCompile()}
        fullWidth
      />
    </>
  );
}

const styles = StyleSheet.create({
  metaCard: {
    padding: 14,
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    gap: Spacing.sm + 4,
  },
  metaHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  fieldGroup: {
    gap: 8,
  },
  chipsRow: {
    gap: 8,
    paddingVertical: 2,
  },
  section: {
    gap: 8,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 4,
  },
  bulkActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  cardList: {
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  chapterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  chapterIndex: {
    width: 28,
    height: 28,
    borderRadius: NATIVE_RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chapterIndexText: {
    fontWeight: '700',
  },
  reorderButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconAction: {
    width: 30,
    height: 30,
    borderRadius: NATIVE_RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledAction: {
    opacity: 0.35,
  },
  articleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 58,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: NATIVE_RADII.pill,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  articleInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  exportSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  flex: {
    flex: 1,
  },
});
