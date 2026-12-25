// =====================================================================
// 🌍 StudioTranslateScreen — Traduction IA d'article ou texte libre
// =====================================================================
// Sélecteur d'article existant (chargé via GET /v1/articles/by-id/{id})
// ou saisie texte libre (max 12 000 car.), choix de langue cible aligné
// sur Go (`ai.TargetLanguages`), appel `POST /v1/ai/translate`, copie
// presse-papiers (`expo-clipboard`) ou création directe d'un brouillon
// traduit (`POST /v1/articles` → `/studio/articles/{id}`).
// =====================================================================

import type { StudioArticle } from '@qoe/sdk/mobile';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { router, type Href } from 'expo-router';
import {
  Check,
  ChevronRight,
  Copy,
  FilePlus2,
  FileText,
  Languages,
  Sparkles,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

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
  NativeSheet,
  NativeText,
  NativeTextField,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

type SourceMode = 'article' | 'text';

const MAX_TRANSLATE_CHARS = 12_000;

const TARGET_LANGUAGES: readonly { code: string; label: string }[] = [
  { code: 'fr', label: 'Français' },
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Español' },
  { code: 'de', label: 'Deutsch' },
  { code: 'it', label: 'Italiano' },
  { code: 'pt', label: 'Português' },
];

function looksLikeHtml(value: string): boolean {
  return /<(p|h[1-6]|div|ul|ol|li|blockquote|br|strong|em)\b/i.test(value);
}

export function StudioTranslateScreen() {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const {
    publisherId,
    workspaceType,
    isCreator,
    isLoading: workspaceLoading,
    refetch: refetchWorkspace,
  } = useStudioWorkspace();

  const [mode, setMode] = useState<SourceMode>('article');
  const [target, setTarget] = useState('en');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedArticle, setSelectedArticle] = useState<StudioArticle | null>(null);
  const [loadingArticle, setLoadingArticle] = useState(false);
  const [sourceTitle, setSourceTitle] = useState('');
  const [sourceText, setSourceText] = useState('');
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const [resultTitle, setResultTitle] = useState('');
  const [resultText, setResultText] = useState('');
  const [resultTarget, setResultTarget] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [creatingDraft, setCreatingDraft] = useState(false);

  const articlesQuery = useQuery({
    queryKey: ['studio', 'translate', 'articles', publisherId, workspaceType],
    enabled: isCreator && Boolean(publisherId),
    queryFn: async () => {
      const res = await apiClient.listStudioArticles({
        publisherId: publisherId!,
        workspaceType,
      });
      if (!res.ok) throw new Error(res.error);
      return Array.isArray(res.data) ? res.data : [];
    },
  });

  const articles = useMemo(() => articlesQuery.data ?? [], [articlesQuery.data]);
  const targetLabel = TARGET_LANGUAGES.find((lang) => lang.code === target)?.label ?? target;
  const charCount = sourceText.length;
  const overLimit = charCount > MAX_TRANSLATE_CHARS;

  async function selectArticle(article: StudioArticle) {
    setPickerOpen(false);
    setLoadingArticle(true);
    setTranslateError(null);
    setResultTitle('');
    setResultText('');
    setResultTarget(null);
    try {
      const res = await apiClient.getStudioArticle(article.id);
      const full = res.ok && res.data ? res.data : article;
      setSelectedArticle(full);
      setSourceTitle(full.title || '');
      setSourceText(full.content || '');
      playHaptic('Selection');
    } catch {
      setSelectedArticle(article);
      setSourceTitle(article.title || '');
      setSourceText(article.content || '');
    } finally {
      setLoadingArticle(false);
    }
  }

  async function handleTranslate() {
    if (translating) return;
    const trimmed = sourceText.trim();
    if (!trimmed) {
      setTranslateError(
        t(
          'studio.translate_text_required',
          'Choisissez un article ou saisissez un texte à traduire.'
        )
      );
      playHaptic('Error');
      return;
    }
    if (overLimit) {
      setTranslateError(
        t('studio.translate_over_limit', 'Le texte dépasse la limite de {max} caractères.', {
          max: MAX_TRANSLATE_CHARS,
        })
      );
      playHaptic('Error');
      return;
    }

    setTranslating(true);
    setTranslateError(null);
    try {
      const titleToTranslate = mode === 'article' ? sourceTitle.trim() : '';
      const [bodyRes, titleRes] = await Promise.all([
        apiClient.translateText({ text: trimmed, target }),
        titleToTranslate
          ? apiClient.translateText({ text: titleToTranslate, target })
          : Promise.resolve(null),
      ]);

      if (!bodyRes.ok) throw new Error(bodyRes.error);

      setResultText(bodyRes.data.text);
      setResultTitle(titleRes && titleRes.ok ? titleRes.data.text : titleToTranslate);
      setResultTarget(bodyRes.data.target || target);
      setCopied(false);
      playHaptic('Success');
      Toast.show(
        t('studio.translate_done_toast', 'Traduction prête en {lang}.', { lang: targetLabel }),
        'success'
      );
    } catch (err) {
      playHaptic('Error');
      const message =
        err instanceof Error
          ? err.message
          : t('studio.translate_error', 'Impossible de traduire ce texte pour le moment.');
      setTranslateError(message);
      Toast.show(message, 'error');
    } finally {
      setTranslating(false);
    }
  }

  async function handleCopy() {
    if (!resultText) return;
    const combined = resultTitle ? `${resultTitle}\n\n${resultText}` : resultText;
    try {
      await Clipboard.setStringAsync(combined);
      playHaptic('Success');
      setCopied(true);
      Toast.show(t('studio.translate_copied', 'Traduction copiée.'), 'success');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      playHaptic('Error');
      Toast.show(t('studio.translate_copy_error', 'Copie impossible.'), 'error');
    }
  }

  async function handleCreateDraft() {
    if (creatingDraft || !resultText) return;
    if (!publisherId) {
      router.push('/studio/articles/new' as Href);
      return;
    }
    setCreatingDraft(true);
    try {
      const draftTitle =
        resultTitle.trim() ||
        (selectedArticle?.title
          ? `${selectedArticle.title} (${(resultTarget || target).toUpperCase()})`
          : t('studio.translate_default_draft_title', 'Brouillon traduit ({lang})', {
              lang: (resultTarget || target).toUpperCase(),
            }));
      const res = await apiClient.createArticle({
        publisherId,
        title: draftTitle,
        content: resultText,
        contentFormat: looksLikeHtml(resultText) ? 'html' : 'markdown',
        language: resultTarget || target,
        published: false,
      });
      if (!res.ok) throw new Error(res.error);
      playHaptic('Success');
      Toast.show(t('studio.translate_draft_created', 'Brouillon traduit créé.'), 'success');
      await queryClient.invalidateQueries({ queryKey: ['studio', 'articles'] });
      router.push(`/studio/articles/${res.data.id}` as Href);
    } catch (err) {
      playHaptic('Error');
      Toast.show(
        err instanceof Error
          ? err.message
          : t('studio.translate_draft_error', 'Impossible de créer le brouillon traduit.'),
        'error'
      );
    } finally {
      setCreatingDraft(false);
    }
  }

  const screen = (body: React.ReactNode) => (
    <StudioScreenShell
      title={t('studio.translate_title', 'Traduction')}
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
        icon={<Languages size={28} color={palette.textSecondary} strokeWidth={1.85} />}
        title={t('studio.not_creator_title', 'Espace créateur requis')}
        message={t(
          'studio.translate_not_creator_desc',
          'Activez votre espace créateur pour traduire vos articles et brouillons.'
        )}
        action={{ label: t('common.retry', 'Réessayer'), onPress: refetchWorkspace }}
      />
    );
  }

  return screen(
    <>
      <View style={styles.modeRow}>
        <NativeFilterChip
          label={t('studio.translate_mode_article', 'Article existant')}
          selected={mode === 'article'}
          tone="monochrome"
          icon={
            <FileText
              size={14}
              color={mode === 'article' ? palette.background : palette.textSecondary}
              strokeWidth={2}
            />
          }
          onPress={() => {
            playHaptic('Selection');
            setMode('article');
            setTranslateError(null);
          }}
        />
        <NativeFilterChip
          label={t('studio.translate_mode_text', 'Texte libre')}
          selected={mode === 'text'}
          tone="monochrome"
          icon={
            <Languages
              size={14}
              color={mode === 'text' ? palette.background : palette.textSecondary}
              strokeWidth={2}
            />
          }
          onPress={() => {
            playHaptic('Selection');
            setMode('text');
            setTranslateError(null);
          }}
        />
      </View>

      {mode === 'article' ? (
        <View style={styles.section}>
          <Pressable
            onPress={() => {
              playHaptic('Light');
              setPickerOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel={t('studio.translate_pick_article', 'Choisir un article')}
            style={({ pressed }) => [
              styles.pickerCard,
              {
                backgroundColor: pressed ? palette.surfaceSelected : palette.card,
                borderColor: selectedArticle ? palette.primary : palette.border,
              },
            ]}
          >
            <View style={[styles.pickerIcon, { backgroundColor: palette.primarySoft }]}>
              <FileText size={18} color={palette.primary} strokeWidth={2} />
            </View>
            <View style={styles.pickerInfo}>
              <NativeText variant="caption" tone="secondary">
                {t('studio.translate_source_article', 'Article source')}
              </NativeText>
              <NativeText variant="callout" numberOfLines={2}>
                {selectedArticle
                  ? selectedArticle.title || t('studio.untitled', 'Sans titre')
                  : t('studio.translate_select_placeholder', 'Sélectionner un article…')}
              </NativeText>
            </View>
            <ChevronRight size={18} color={palette.textSecondary} strokeWidth={2} />
          </Pressable>

          {loadingArticle ? (
            <NativeLoadingState
              inline
              label={t('studio.translate_loading_article', 'Chargement du contenu…')}
            />
          ) : selectedArticle ? (
            <View style={styles.charMetaRow}>
              <NativeBadge
                label={
                  selectedArticle.published
                    ? t('studio.status_published', 'Publié')
                    : t('studio.status_draft', 'Brouillon')
                }
                tone={selectedArticle.published ? 'success' : 'neutral'}
              />
              <NativeText variant="caption" tone={overLimit ? 'danger' : 'tertiary'} tabularNums>
                {`${charCount} / ${MAX_TRANSLATE_CHARS}`}
              </NativeText>
            </View>
          ) : null}
        </View>
      ) : (
        <View style={styles.section}>
          <NativeTextField
            label={t('studio.translate_free_text_label', 'Texte à traduire')}
            value={sourceText}
            onChangeText={(value) => {
              setSourceText(value);
              if (translateError) setTranslateError(null);
            }}
            placeholder={t(
              'studio.translate_free_text_placeholder',
              'Collez ici votre extrait, titre ou article en Markdown/HTML…'
            )}
            multiline
            numberOfLines={6}
            inputStyle={styles.freeTextInput}
          />
          <View style={styles.charMetaRow}>
            <NativeText variant="caption" tone="tertiary">
              {t('studio.translate_format_hint', 'Markdown et HTML conservés.')}
            </NativeText>
            <NativeText variant="caption" tone={overLimit ? 'danger' : 'tertiary'} tabularNums>
              {`${charCount} / ${MAX_TRANSLATE_CHARS}`}
            </NativeText>
          </View>
        </View>
      )}

      <View style={styles.section}>
        <NativeText variant="overline" tone="secondary" style={styles.sectionLabel}>
          {t('studio.translate_target_label', 'Langue cible').toLocaleUpperCase()}
        </NativeText>
        <View style={styles.chipsWrap}>
          {TARGET_LANGUAGES.map((lang) => (
            <NativeFilterChip
              key={lang.code}
              label={lang.label}
              selected={target === lang.code}
              tone="brand"
              onPress={() => {
                playHaptic('Selection');
                setTarget(lang.code);
              }}
            />
          ))}
        </View>
      </View>

      {translateError ? <NativeInlineMessage message={translateError} tone="danger" /> : null}

      <NativeButton
        label={
          translating
            ? t('studio.translate_running', 'Traduction en cours…')
            : t('studio.translate_cta', 'Traduire en {lang}', { lang: targetLabel })
        }
        variant="primary"
        loading={translating}
        disabled={translating || !sourceText.trim() || overLimit || loadingArticle}
        icon={
          translating ? undefined : <Sparkles size={17} color={palette.onPrimary} strokeWidth={2} />
        }
        onPress={() => void handleTranslate()}
        fullWidth
      />

      {resultText ? (
        <View
          style={[
            styles.resultCard,
            { backgroundColor: palette.creatorSurface, borderColor: palette.creatorBorder },
          ]}
        >
          <View style={styles.resultHeader}>
            <View style={styles.resultTitleRow}>
              <Languages size={16} color={palette.primary} strokeWidth={2} />
              <NativeText variant="bodyStrong">
                {t('studio.translate_preview_title', 'Aperçu traduit')}
              </NativeText>
            </View>
            <NativeBadge label={(resultTarget || target).toUpperCase()} tone="brand" />
          </View>

          {resultTitle ? (
            <NativeText variant="heading" selectable>
              {resultTitle}
            </NativeText>
          ) : null}

          <View
            style={[
              styles.resultBody,
              { backgroundColor: palette.background, borderColor: palette.border },
            ]}
          >
            <NativeText variant="body" selectable>
              {resultText}
            </NativeText>
          </View>

          <View style={styles.resultActions}>
            <NativeButton
              label={
                copied
                  ? t('studio.translate_copied_short', 'Copié')
                  : t('studio.translate_copy', 'Copier')
              }
              variant="outline"
              size="sm"
              icon={
                copied ? (
                  <Check size={15} color={palette.success} strokeWidth={2.4} />
                ) : (
                  <Copy size={15} color={palette.text} strokeWidth={2} />
                )
              }
              onPress={() => void handleCopy()}
              style={styles.flex}
            />
            <NativeButton
              label={t('studio.translate_create_draft', 'Créer un brouillon traduit')}
              variant="primary"
              size="sm"
              loading={creatingDraft}
              disabled={creatingDraft}
              icon={
                creatingDraft ? undefined : (
                  <FilePlus2 size={15} color={palette.onPrimary} strokeWidth={2} />
                )
              }
              onPress={() => void handleCreateDraft()}
              style={styles.flex}
            />
          </View>
        </View>
      ) : null}

      {/* ── Sheet sélection article ────────────────────────────────── */}
      <NativeSheet
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title={t('studio.translate_pick_article', 'Choisir un article')}
        subtitle={t('studio.translate_pick_subtitle', 'Publiés et brouillons de la publication')}
        bottomInset={insets.bottom}
        cancelLabel={t('common.cancel', 'Annuler')}
        closeAccessibilityLabel={t('common.close', 'Fermer')}
        showCancel
      >
        {articlesQuery.isPending ? (
          <NativeLoadingState label={t('studio.loading_articles', 'Chargement des articles…')} />
        ) : articlesQuery.isError ? (
          <NativeErrorState
            message={t('studio.error_articles', 'Impossible de charger vos articles.')}
            onRetry={() => void articlesQuery.refetch()}
            retryLabel={t('common.retry', 'Réessayer')}
          />
        ) : articles.length === 0 ? (
          <NativeEmptyState
            compact
            icon={<FileText size={24} color={palette.textSecondary} strokeWidth={1.85} />}
            title={t('studio.articles_empty_title', 'Aucun article')}
            message={t(
              'studio.translate_articles_empty',
              'Écrivez un article ou basculez en mode Texte libre.'
            )}
          />
        ) : (
          <ScrollView style={styles.pickerScroll} showsVerticalScrollIndicator={false}>
            <View
              style={[
                styles.pickerList,
                { backgroundColor: palette.card, borderColor: palette.border },
              ]}
            >
              {articles.map((article, index) => {
                const isSelected = selectedArticle?.id === article.id;
                return (
                  <Pressable
                    key={article.id}
                    onPress={() => void selectArticle(article)}
                    style={({ pressed }) => [
                      styles.pickerRow,
                      index > 0
                        ? {
                            borderTopWidth: StyleSheet.hairlineWidth,
                            borderTopColor: palette.border,
                          }
                        : null,
                      pressed ? { backgroundColor: palette.surfaceSelected } : null,
                    ]}
                  >
                    <View style={styles.pickerInfo}>
                      <NativeText variant="callout" numberOfLines={2}>
                        {article.title || t('studio.untitled', 'Sans titre')}
                      </NativeText>
                      <NativeText variant="caption" tone="tertiary" tabularNums>
                        {`${article.published ? t('studio.status_published', 'Publié') : t('studio.status_draft', 'Brouillon')} · ${formatStudioRelative(article.updatedAt || article.createdAt)}`}
                      </NativeText>
                    </View>
                    {isSelected ? (
                      <Check size={18} color={palette.primary} strokeWidth={2.4} />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        )}
      </NativeSheet>
    </>
  );
}

const styles = StyleSheet.create({
  modeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  section: {
    gap: 8,
  },
  sectionLabel: {
    paddingHorizontal: 4,
  },
  pickerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 64,
  },
  pickerIcon: {
    width: 36,
    height: 36,
    borderRadius: NATIVE_RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  freeTextInput: {
    minHeight: 148,
    textAlignVertical: 'top',
  },
  charMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 4,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  resultCard: {
    padding: 14,
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  resultHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  resultTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  resultBody: {
    padding: 12,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  resultActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pickerScroll: {
    maxHeight: 380,
  },
  pickerList: {
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 56,
  },
  flex: {
    flex: 1,
  },
});
