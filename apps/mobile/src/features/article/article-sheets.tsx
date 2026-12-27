import { formatCompactCount } from '@qoe/formatters';
import { router } from 'expo-router';
import {
  BarChart3,
  Check,
  Flag,
  Link2,
  Pencil,
  Quote,
  Share as ShareIcon,
  ShieldCheck,
} from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import {
  NativeButton,
  NativeInlineMessage,
  NativeLoadingState,
  NativeSheet,
  NativeText,
  NativeTextField,
  useNativeTheme,
} from '@/components/ui';
import { t } from '@/lib/i18n';

import { articleStyles as styles } from './article-styles';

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
  bottomInset,
  onSelectScale,
  onClose,
}: {
  visible: boolean;
  fontScalePercent: number;
  bottomInset: number;
  onSelectScale: (percent: (typeof FONT_SCALE_OPTIONS)[number]) => void;
  onClose: () => void;
}) {
  const { palette } = useNativeTheme();

  return (
    <NativeSheet
      visible={visible}
      onClose={onClose}
      title={t('article.text_size', 'Taille du texte')}
      subtitle={t('article.text_size_hint', 'Appliquée immédiatement à votre lecture')}
      bottomInset={bottomInset}
    >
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
  return (
    <NativeSheet
      visible={visible}
      onClose={onClose}
      title={t('article.quote_in_thought', 'Citer en pensée')}
      subtitle={articleTitle}
      bottomInset={bottomInset}
    >
      <View style={styles.quoteSheetBody}>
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
