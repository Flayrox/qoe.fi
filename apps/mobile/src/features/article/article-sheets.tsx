import { formatCompactCount } from '@qoe/formatters';
import { router } from 'expo-router';
import {
  BarChart3,
  Check,
  Copy,
  Flag,
  Link2,
  List,
  Pencil,
  Quote,
  Share as ShareIcon,
  ShieldCheck,
} from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import {
  NATIVE_RADII,
  NATIVE_SPACING,
  NativeAvatar,
  NativeBadge,
  NativeButton,
  NativeInlineMessage,
  NativeLoadingState,
  NativeSegmentedControl,
  NativeSheet,
  NativeText,
  NativeTextField,
  useNativeTheme,
} from '@/components/ui';
import type { HighlightLike } from '@/components/article/html-blocks-core';
import { t } from '@/lib/i18n';

import { articleStyles as styles } from './article-styles';
import {
  DEFAULT_READER_PREFS,
  READER_LINE_HEIGHT_MULTIPLIER,
  resolvePaperColors,
  type ReaderFontFamily,
  type ReaderLineHeightKey,
  type ReaderPaperTheme,
  type ReaderPreferences,
} from './reader-prefs';

export const FONT_SCALE_OPTIONS = [90, 100, 110, 125] as const;

type ArticleStatsData = {
  totalViews: number;
  completionRate: number;
  likes: number;
  bookmarks: number;
  comments: number;
  annotations: number;
};

function StatTile({ label, value }: { label: string; value: string }) {
  const { palette } = useNativeTheme();
  return (
    <View
      style={[
        styles.statTile,
        { backgroundColor: palette.creatorSurface, borderColor: palette.creatorBorder },
      ]}
    >
      <NativeText variant="title" tabularNums>
        {value}
      </NativeText>
      <NativeText variant="caption" tone="secondary" numberOfLines={1}>
        {label}
      </NativeText>
    </View>
  );
}

export function ArticleTextSettingsSheet({
  visible,
  fontScalePercent,
  readerPrefs = DEFAULT_READER_PREFS,
  bottomInset,
  onSelectScale,
  onChangePrefs,
  onClose,
}: {
  visible: boolean;
  fontScalePercent: number;
  readerPrefs?: ReaderPreferences;
  bottomInset: number;
  onSelectScale: (percent: (typeof FONT_SCALE_OPTIONS)[number]) => void;
  onChangePrefs?: (next: ReaderPreferences) => void;
  onClose: () => void;
}) {
  const { palette } = useNativeTheme();
  const paper = resolvePaperColors(readerPrefs.paperTheme);
  const previewBg = paper?.background ?? palette.card;
  const previewFg = paper?.text ?? palette.text;
  const previewFontSize = Math.round(16 * (fontScalePercent / 100));
  const previewLineHeight = Math.round(
    previewFontSize * READER_LINE_HEIGHT_MULTIPLIER[readerPrefs.lineHeight]
  );

  const setPref = <K extends keyof ReaderPreferences>(key: K, value: ReaderPreferences[K]) => {
    onChangePrefs?.({ ...readerPrefs, [key]: value });
  };

  return (
    <NativeSheet
      visible={visible}
      onClose={onClose}
      title={t('article.text_settings_title', 'Confort de lecture')}
      subtitle={t('article.text_size_hint', 'Appliqué immédiatement à votre lecture')}
      bottomInset={bottomInset}
    >
      <View style={{ gap: NATIVE_SPACING.md }}>
        {/* Aperçu en direct */}
        <View
          style={{
            backgroundColor: previewBg,
            borderColor: palette.border,
            borderWidth: 1,
            borderRadius: NATIVE_RADII.md,
            padding: NATIVE_SPACING.md,
          }}
        >
          <NativeText
            variant={readerPrefs.fontFamily === 'serif' ? 'editorialBody' : 'body'}
            color={previewFg}
            style={{ fontSize: previewFontSize, lineHeight: previewLineHeight }}
          >
            {t(
              'article.reader_preview_sample',
              '« La lecture longue mérite du calme, une belle marge et un papier qui repose les yeux. »'
            )}
          </NativeText>
        </View>

        {/* Taille */}
        <View style={styles.scaleOptionsRow}>
          {FONT_SCALE_OPTIONS.map((percent) => {
            const active = Math.round(fontScalePercent) === percent;
            return (
              <Pressable
                key={percent}
                onPress={() => onSelectScale(percent)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={({ pressed }) => [
                  styles.scaleOption,
                  {
                    backgroundColor: active
                      ? palette.primarySoft
                      : pressed
                        ? palette.surfaceSelected
                        : palette.card,
                    borderColor: active ? palette.primary : palette.border,
                  },
                ]}
              >
                <NativeText
                  variant="editorialTitle"
                  color={active ? palette.primary : palette.text}
                  style={{ fontSize: Math.round(18 * (percent / 100)) }}
                >
                  Aa
                </NativeText>
                <NativeText
                  variant="caption"
                  color={active ? palette.primary : palette.textSecondary}
                  tabularNums
                >
                  {percent} %
                </NativeText>
                {active ? <Check size={13} color={palette.primary} strokeWidth={2.5} /> : null}
              </Pressable>
            );
          })}
        </View>

        {onChangePrefs ? (
          <View style={{ gap: NATIVE_SPACING.sm }}>
            <NativeText variant="caption" tone="secondary">
              {t('article.reader_font_label', 'Police')}
            </NativeText>
            <NativeSegmentedControl<ReaderFontFamily>
              options={[
                { key: 'serif', label: t('article.reader_font_serif', 'Newsreader') },
                { key: 'sans', label: t('article.reader_font_sans', 'Sans-serif') },
              ]}
              value={readerPrefs.fontFamily}
              onChange={(val) => setPref('fontFamily', val)}
            />

            <NativeText variant="caption" tone="secondary">
              {t('article.reader_line_height_label', 'Interligne')}
            </NativeText>
            <NativeSegmentedControl<ReaderLineHeightKey>
              options={[
                { key: 'compact', label: t('article.reader_lh_compact', 'Compact') },
                { key: 'normal', label: t('article.reader_lh_normal', 'Confort') },
                { key: 'relaxed', label: t('article.reader_lh_relaxed', 'Aéré') },
              ]}
              value={readerPrefs.lineHeight}
              onChange={(val) => setPref('lineHeight', val)}
            />

            <NativeText variant="caption" tone="secondary">
              {t('article.reader_paper_label', 'Papier')}
            </NativeText>
            <NativeSegmentedControl<ReaderPaperTheme>
              options={[
                { key: 'default', label: t('article.reader_paper_default', 'Système') },
                { key: 'sepia', label: t('article.reader_paper_sepia', 'Sépia') },
                { key: 'oled', label: t('article.reader_paper_oled', 'OLED') },
              ]}
              value={readerPrefs.paperTheme}
              onChange={(val) => setPref('paperTheme', val)}
            />
          </View>
        ) : null}
      </View>
    </NativeSheet>
  );
}

export function ArticleShareSheet({
  visible,
  bottomInset,
  onClose,
  onSystemShare,
  onCopyLink,
  onOpenQuote,
}: {
  visible: boolean;
  bottomInset: number;
  onClose: () => void;
  onSystemShare: () => void;
  onCopyLink: () => void;
  onOpenQuote: () => void;
}) {
  return (
    <NativeSheet
      visible={visible}
      onClose={onClose}
      title={t('article.share', 'Partager l’article')}
      bottomInset={bottomInset}
      groups={[
        {
          items: [
            {
              key: 'system-share',
              label: t('article.share_system', 'Partager…'),
              icon: ShareIcon,
              onPress: onSystemShare,
            },
            {
              key: 'copy-link',
              label: t('article.copy_link', 'Copier le lien'),
              icon: Link2,
              onPress: onCopyLink,
            },
            {
              key: 'quote-thought',
              label: t('article.quote_in_thought', 'Citer en pensée'),
              icon: Quote,
              onPress: () => {
                onClose();
                onOpenQuote();
              },
            },
          ],
        },
      ]}
      showCancel
      cancelLabel={t('common.cancel', 'Annuler')}
    />
  );
}

export function ArticleQuoteSheet({
  visible,
  articleTitle,
  commentary,
  busy,
  bottomInset,
  onChangeCommentary,
  onSubmit,
  onClose,
}: {
  visible: boolean;
  articleTitle: string;
  commentary: string;
  busy: boolean;
  bottomInset: number;
  onChangeCommentary: (value: string) => void;
  onSubmit: () => void;
  onClose: () => void;
}) {
  const { palette } = useNativeTheme();
  const [cardTheme, setCardTheme] = useState<'paper' | 'oled'>('paper');
  const cardBg = cardTheme === 'oled' ? 'hsl(0, 0%, 4%)' : 'hsl(39, 48%, 93%)';
  const cardFg = cardTheme === 'oled' ? 'hsl(0, 0%, 96%)' : 'hsl(30, 22%, 17%)';
  const cardMuted = cardTheme === 'oled' ? 'hsl(0, 0%, 62%)' : 'hsl(31, 14%, 40%)';

  return (
    <NativeSheet
      visible={visible}
      onClose={onClose}
      title={t('article.quote_in_thought', 'Citer en pensée')}
      subtitle={articleTitle}
      bottomInset={bottomInset}
    >
      <View style={styles.quoteSheetBody}>
        {/* Carte éditoriale de citation (aperçu Papier / OLED) */}
        <Pressable
          onPress={() => setCardTheme((prev) => (prev === 'paper' ? 'oled' : 'paper'))}
          accessibilityRole="button"
          accessibilityLabel={t('article.quote_card_toggle', 'Changer le fond de la carte')}
          style={{
            backgroundColor: cardBg,
            borderColor: palette.border,
            borderWidth: 1,
            borderRadius: NATIVE_RADII.md,
            padding: NATIVE_SPACING.md,
            gap: NATIVE_SPACING.xs,
          }}
        >
          <NativeText variant="editorialQuote" color={cardFg} numberOfLines={3}>
            « {commentary.trim() || articleTitle} »
          </NativeText>
          <NativeText variant="micro" color={cardMuted} numberOfLines={1}>
            {articleTitle} · {cardTheme === 'oled' ? 'OLED' : t('article.quote_paper', 'Papier')}
          </NativeText>
        </Pressable>

        <NativeTextField
          value={commentary}
          onChangeText={onChangeCommentary}
          placeholder={t('article.quote_placeholder', 'Ajoutez votre point de vue…')}
          multiline
          maxLength={500}
          editable={!busy}
        />
        <NativeButton
          label={t('article.publish_quote', 'Publier la pensée')}
          variant="primary"
          size="md"
          loading={busy}
          disabled={busy}
          onPress={onSubmit}
        />
      </View>
    </NativeSheet>
  );
}

export function ArticleMoreSheet({
  visible,
  articleId,
  articleTitle,
  isOwn,
  bottomInset,
  onClose,
  onOpenStats,
  onCopyLink,
  onOpenReport,
}: {
  visible: boolean;
  articleId: string;
  articleTitle: string;
  isOwn: boolean;
  bottomInset: number;
  onClose: () => void;
  onOpenStats: () => void;
  onCopyLink: () => void;
  onOpenReport: () => void;
}) {
  return (
    <NativeSheet
      visible={visible}
      onClose={onClose}
      title={articleTitle}
      bottomInset={bottomInset}
      groups={[
        ...(isOwn
          ? [
              {
                title: t('article.creator_section', 'Créateur'),
                items: [
                  {
                    key: 'edit',
                    label: t('article.creator_edit', 'Modifier'),
                    icon: Pencil,
                    onPress: () => {
                      onClose();
                      router.push({
                        pathname: '/studio/articles/[id]',
                        params: { id: articleId },
                      });
                    },
                  },
                  {
                    key: 'moderate',
                    label: t('article.creator_moderate', 'Modérer'),
                    icon: ShieldCheck,
                    onPress: () => {
                      onClose();
                      router.push('/studio/comments');
                    },
                  },
                  {
                    key: 'stats',
                    label: t('article.creator_stats', 'Statistiques'),
                    icon: BarChart3,
                    onPress: () => {
                      onClose();
                      onOpenStats();
                    },
                  },
                ],
              },
            ]
          : []),
        {
          items: [
            {
              key: 'copy-link',
              label: t('article.copy_link', 'Copier le lien'),
              icon: Link2,
              onPress: onCopyLink,
            },
            {
              key: 'report',
              label: t('article.report', 'Signaler l’article'),
              icon: Flag,
              destructive: true,
              onPress: () => {
                onClose();
                onOpenReport();
              },
            },
          ],
        },
      ]}
      showCancel
      cancelLabel={t('common.cancel', 'Annuler')}
    />
  );
}

export function ArticleStatsSheet({
  visible,
  isPending,
  isError,
  stats,
  locale,
  bottomInset,
  onClose,
}: {
  visible: boolean;
  isPending: boolean;
  isError: boolean;
  stats: ArticleStatsData | null | undefined;
  locale: string;
  bottomInset: number;
  onClose: () => void;
}) {
  return (
    <NativeSheet
      visible={visible}
      onClose={onClose}
      title={t('article.creator_stats', 'Statistiques')}
      subtitle={t('article.stats_period', '30 derniers jours')}
      bottomInset={bottomInset}
    >
      {isPending ? (
        <NativeLoadingState
          label={t('article.stats_loading', 'Chargement des statistiques…')}
          inline
          size="small"
        />
      ) : isError || !stats ? (
        <NativeInlineMessage
          message={t('article.stats_error', 'Statistiques indisponibles pour le moment.')}
          tone="danger"
        />
      ) : (
        <View style={styles.statsGrid}>
          <StatTile
            label={t('article.stat_views', 'Vues')}
            value={formatCompactCount(stats.totalViews, { locale })}
          />
          <StatTile
            label={t('article.stat_completion', 'Complétion')}
            value={`${Math.round(stats.completionRate)}%`}
          />
          <StatTile
            label={t('article.stat_likes', 'J’aime')}
            value={formatCompactCount(stats.likes, { locale })}
          />
          <StatTile
            label={t('article.stat_bookmarks', 'Signets')}
            value={formatCompactCount(stats.bookmarks, { locale })}
          />
          <StatTile
            label={t('article.stat_comments', 'Commentaires')}
            value={formatCompactCount(stats.comments, { locale })}
          />
          <StatTile
            label={t('article.stat_annotations', 'Annotations')}
            value={formatCompactCount(stats.annotations, { locale })}
          />
        </View>
      )}
    </NativeSheet>
  );
}

/**
 * Carte dédiée aux passages expliqués par l'auteur (`isOfficial` / note auteur).
 * S'ouvre au tap direct sur un passage souligné par l'auteur dans l'article.
 */
export function AuthorNoteSheet({
  visible,
  highlight,
  author,
  isOwn,
  bottomInset,
  onCopyExcerpt,
  onQuoteExcerpt,
  onOpenAllNotes,
  onEdit,
  onClose,
}: {
  visible: boolean;
  highlight: HighlightLike | null;
  author: { id?: string; name: string; username?: string | null; logoUrl?: string | null };
  isOwn: boolean;
  bottomInset: number;
  onCopyExcerpt: (text: string) => void;
  onQuoteExcerpt: (text: string) => void;
  onOpenAllNotes: () => void;
  onEdit?: (highlight: HighlightLike) => void;
  onClose: () => void;
}) {
  const { palette } = useNativeTheme();
  const excerpt = highlight?.text?.trim() ?? '';
  const note = highlight?.note?.trim() ?? '';

  return (
    <NativeSheet
      visible={visible && Boolean(highlight)}
      onClose={onClose}
      title={t('annotations.author_note_title', 'Note de l’auteur')}
      bottomInset={bottomInset}
    >
      {highlight ? (
        <View style={{ gap: NATIVE_SPACING.md, paddingBottom: NATIVE_SPACING.xs }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: NATIVE_SPACING.sm }}>
            <NativeAvatar
              user={{
                id: author.id,
                name: author.name,
                username: author.username ?? undefined,
                logoUrl: author.logoUrl ?? undefined,
              }}
              size="sm"
            />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <NativeText variant="bodyStrong" numberOfLines={1}>
                {author.name}
              </NativeText>
              {author.username ? (
                <NativeText variant="caption" tone="secondary" numberOfLines={1}>
                  @{author.username}
                </NativeText>
              ) : null}
            </View>
            <NativeBadge label={t('annotations.author_badge', 'Auteur')} tone="brand" size="sm" />
          </View>

          {excerpt ? (
            <View
              style={{
                borderLeftWidth: 2,
                borderLeftColor: palette.primary,
                paddingLeft: NATIVE_SPACING.gutter,
                paddingVertical: 4,
              }}
            >
              <NativeText variant="editorialQuote" tone="secondary" numberOfLines={6}>
                « {excerpt} »
              </NativeText>
            </View>
          ) : null}

          {note ? (
            <NativeText variant="body">{note}</NativeText>
          ) : (
            <NativeText variant="footnote" tone="secondary" italic>
              {t('annotations.author_highlight_only', 'Passage mis en avant par l’auteur.')}
            </NativeText>
          )}

          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              gap: NATIVE_SPACING.sm,
              paddingTop: NATIVE_SPACING.xs,
            }}
          >
            {excerpt ? (
              <NativeButton
                label={t('annotations.copy_excerpt', 'Copier')}
                variant="secondary"
                size="sm"
                icon={<Copy size={14} color={palette.text} strokeWidth={2} />}
                onPress={() => onCopyExcerpt(excerpt)}
              />
            ) : null}
            {excerpt ? (
              <NativeButton
                label={t('article.quote', 'Citer')}
                variant="secondary"
                size="sm"
                icon={<Quote size={14} color={palette.text} strokeWidth={2} />}
                onPress={() => onQuoteExcerpt(excerpt)}
              />
            ) : null}
            <NativeButton
              label={t('annotations.all_notes', 'Toutes les notes')}
              variant="ghost"
              size="sm"
              icon={<List size={14} color={palette.textSecondary} strokeWidth={2} />}
              onPress={onOpenAllNotes}
            />
            {isOwn && onEdit ? (
              <NativeButton
                label={t('article.creator_edit', 'Modifier')}
                variant="ghost"
                size="sm"
                icon={<Pencil size={14} color={palette.primary} strokeWidth={2} />}
                onPress={() => onEdit(highlight)}
              />
            ) : null}
          </View>
        </View>
      ) : null}
    </NativeSheet>
  );
}
