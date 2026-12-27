// =====================================================================
// 🎛️ StudioDashboardScreen — Accueil Créateur vivant (unifié, sans doublon)
// =====================================================================
// Les 4 pôles vivent désormais dans la `Sidebar` Studio et la `LiquidTabBar`
// persistante (`Studio` · `Contenu` · `Stats` · `Audience`). Cet écran va
// droit à l'essentiel façon Substack / Instagram Pro :
//   - Synthèse 4 KPIs `tabular-nums` (calme `creatorSurface` / `creatorBorder`).
//   - 4 raccourcis d'accès direct (`Agenda`, `Newsletters`, `Commentaires`, `Réglages`).
//   - Dernier article publié actionnable.
//   - File « À traiter » (brouillons, articles et pensées programmés).
//   - Morphing 120 Hz de la `LiquidTabBar` branché sur `useScrollCoordination`.
// =====================================================================

import { useQuery } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import {
  CalendarDays,
  ChevronRight,
  Clock,
  FileEdit,
  Mail,
  MessageSquare,
  Settings,
  type LucideIcon,
} from 'lucide-react-native';
import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { LiquidElasticButton } from '@/components/liquid-tab-bar/LiquidElasticButton';
import { CHROME_METRICS } from '@/components/navigation/bottom-chrome-policy';
import { useScrollCoordination } from '@/components/scroll/scroll-context';
import {
  NATIVE_RADII,
  NativeBadge,
  NativeEditorialCard,
  NativeEmptyState,
  NativeErrorState,
  NativeListRow,
  NativeListSeparator,
  NativeLoadingState,
  NativeText,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

import {
  formatStudioCount,
  formatStudioCurrency,
  formatStudioDateTime,
  formatStudioDay,
} from './studio-format';
import { StudioScreenShell } from './studio-shell';

interface QuickShortcut {
  key: string;
  label: string;
  icon: LucideIcon;
  path: Href;
}

function StatItem({
  label,
  value,
  onPress,
}: {
  label: string;
  value: string;
  onPress?: () => void;
}) {
  const { palette } = useNativeTheme();
  const content = (
    <View style={styles.statItem}>
      <NativeText variant="bodyStrong" color={palette.text} tabularNums numberOfLines={1}>
        {value}
      </NativeText>
      <NativeText variant="caption" tone="secondary" numberOfLines={1}>
        {label}
      </NativeText>
    </View>
  );

  if (!onPress) return content;

  return (
    <Pressable
      onPress={() => {
        playHaptic('Light');
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={`${label} ${value}`}
      style={({ pressed }) => [styles.statPressable, pressed ? styles.pressed : null]}
    >
      {content}
    </Pressable>
  );
}

function StudioHubContent({
  publisherId,
  workspaceType,
}: {
  publisherId: string;
  workspaceType: 'PERSONAL' | 'MEDIA';
}) {
  const { palette } = useNativeTheme();
  const { onScrollHandler } = useScrollCoordination();

  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['studio', 'dashboard', publisherId, workspaceType],
    queryFn: async () => {
      const res = await apiClient.getAnalyticsDashboard(publisherId, workspaceType);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  const shortcuts = useMemo<QuickShortcut[]>(
    () => [
      {
        key: 'agenda',
        label: t('studio.shortcut_agenda', 'Agenda'),
        icon: CalendarDays,
        path: '/studio/agenda' as Href,
      },
      {
        key: 'newsletters',
        label: t('studio.shortcut_newsletters', 'Newsletters'),
        icon: Mail,
        path: '/studio/newsletters' as Href,
      },
      {
        key: 'comments',
        label: t('studio.shortcut_comments', 'Commentaires'),
        icon: MessageSquare,
        path: '/studio/comments' as Href,
      },
      {
        key: 'settings',
        label: t('studio.shortcut_settings', 'Réglages'),
        icon: Settings,
        path: '/studio/settings' as Href,
      },
    ],
    []
  );

  if (isPending) {
    return (
      <View style={styles.statePad}>
        <NativeLoadingState label={t('studio.dashboard_loading', 'Chargement des performances…')} />
      </View>
    );
  }

  if (isError || !data) {
    return (
      <View style={styles.statePad}>
        <NativeErrorState
          message={
            error instanceof Error
              ? error.message
              : t('studio.dashboard_error', 'Impossible de charger le tableau de bord.')
          }
          onRetry={() => void refetch()}
          retryLabel={t('studio.retry', 'Réessayer')}
        />
      </View>
    );
  }

  const drafts = data.draftArticles ?? [];
  const scheduledArticles = data.scheduledArticles ?? [];
  const scheduledThoughts = data.scheduledThoughts ?? [];
  const latest = data.latestPublishedArticle;
  const todoCount = drafts.length + scheduledArticles.length + scheduledThoughts.length;

  return (
    <Animated.ScrollView
      onScroll={onScrollHandler}
      scrollEventThrottle={16}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
    >
      {/* ─── Héros éditorial plat (zéro boîte) ─── */}
      <Pressable
        onPress={() => {
          playHaptic('Light');
          router.replace('/studio/analytics' as Href);
        }}
        accessibilityRole="button"
        accessibilityLabel={`${t('studio.stat_pageviews', 'Lectures 30 j')} ${formatStudioCount(data.pageviews30d ?? 0)}`}
        style={({ pressed }) => [styles.heroBlock, pressed ? styles.pressed : null]}
      >
        <NativeText variant="caption" tone="secondary">
          {t('studio.stat_pageviews', 'Lectures 30 j')}
        </NativeText>
        <NativeText style={styles.heroMetric} color={palette.text} tabularNums>
          {formatStudioCount(data.pageviews30d ?? 0)}
        </NativeText>
        <NativeText variant="footnote" tone="tertiary" tabularNums>
          {t('studio.stat_visitors_hint', '{count} visiteurs', {
            count: formatStudioCount(data.visitors30d ?? 0),
          })}
          {' · '}
          {t('studio.stat_published_hint', '{count} publiés', {
            count: formatStudioCount(data.publishedCount ?? 0),
          })}
        </NativeText>
      </Pressable>

      {/* 3 métriques secondaires en ligne, séparées par de fins filets */}
      <View style={[styles.statsBar, { borderColor: palette.border }]}>
        <StatItem
          label={t('studio.stat_subscribers', 'Abonnés')}
          value={formatStudioCount(data.subscribersCount ?? 0)}
          onPress={() => router.replace('/studio/audience' as Href)}
        />
        <View style={[styles.statDivider, { backgroundColor: palette.border }]} />
        <StatItem
          label={t('studio.stat_premium', 'Payants')}
          value={formatStudioCount(data.premiumSubscribersCount ?? 0)}
          onPress={() => router.replace('/studio/audience' as Href)}
        />
        <View style={[styles.statDivider, { backgroundColor: palette.border }]} />
        <StatItem
          label={t('studio.stat_revenue_short', 'Revenus')}
          value={formatStudioCurrency(data.mrrCents ?? 0)}
          onPress={() => router.push('/studio/revenue' as Href)}
        />
      </View>

      {/* 4 raccourcis pilules sans lourdes cartes */}
      <View style={styles.shortcutRow}>
        {shortcuts.map((item) => {
          const Icon = item.icon;
          return (
            <Pressable
              key={item.key}
              onPress={() => {
                playHaptic('Light');
                router.push(item.path);
              }}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              style={({ pressed }) => [
                styles.shortcutPill,
                { backgroundColor: pressed ? palette.surfaceSelected : palette.surfaceElevated },
              ]}
            >
              <Icon size={15} color={palette.text} strokeWidth={1.9} />
              <NativeText variant="caption" numberOfLines={1} style={styles.shortcutLabel}>
                {item.label}
              </NativeText>
            </Pressable>
          );
        })}
      </View>

      {/* Dernier article publié — plein cadre plat */}
      {latest ? (
        <View style={[styles.sectionBlock, { borderTopColor: palette.border }]}>
          <NativeText variant="overline" tone="secondary" style={styles.sectionLabel}>
            {t('studio.latest_title', 'Dernier article publié').toLocaleUpperCase()}
          </NativeText>
          <NativeEditorialCard
            variant="compact"
            title={latest.title}
            category={latest.categoryName}
            readingTimeLabel={t('studio.latest_reading_time', '{minutes} min', {
              minutes: String(latest.readingTime ?? 1),
            })}
            style={styles.latestCard}
            onPress={() =>
              router.push({
                pathname: '/studio/articles/[id]',
                params: { id: latest.id },
              } as Href)
            }
          />
          <View style={styles.latestStats}>
            <NativeText variant="caption" tone="tertiary" tabularNums>
              {t('studio.latest_bookmarks', '{count} signets', {
                count: formatStudioCount(latest._count?.bookmarks ?? 0),
              })}
              {' · '}
              {t('studio.latest_highlights', '{count} surlignages', {
                count: formatStudioCount(latest._count?.highlights ?? 0),
              })}
            </NativeText>
          </View>
        </View>
      ) : null}

      {/* File « À traiter » — liste éditoriale plate */}
      <View style={[styles.sectionBlock, { borderTopColor: palette.border }]}>
        <NativeText variant="overline" tone="secondary" style={styles.sectionLabel}>
          {t('studio.todo_title', 'À traiter').toLocaleUpperCase()}
        </NativeText>
        {todoCount === 0 ? (
          <NativeText variant="footnote" tone="tertiary" style={styles.emptyTodo}>
            {t(
              'studio.todo_empty',
              'Rien en attente : vos brouillons et programmations sont à jour.'
            )}
          </NativeText>
        ) : (
          <View>
            {drafts.slice(0, 3).map((article, index) => (
              <View key={`draft-${article.id}`}>
                <NativeListRow
                  leading={<FileEdit size={17} color={palette.textSecondary} strokeWidth={1.9} />}
                  label={article.title || t('studio.untitled', 'Sans titre')}
                  description={t('studio.updated_on', 'Modifié le {date}', {
                    date: formatStudioDay(article.updatedAt),
                  })}
                  right={
                    <NativeBadge label={t('studio.status_draft', 'Brouillon')} tone="warning" />
                  }
                  onPress={() =>
                    router.push({
                      pathname: '/studio/articles/[id]',
                      params: { id: article.id },
                    } as Href)
                  }
                />
                {index < Math.min(drafts.length, 3) - 1 ||
                scheduledArticles.length > 0 ||
                scheduledThoughts.length > 0 ? (
                  <NativeListSeparator />
                ) : null}
              </View>
            ))}

            {scheduledArticles.slice(0, 2).map((article, index) => (
              <View key={`sched-art-${article.id}`}>
                <NativeListRow
                  leading={<Clock size={17} color={palette.primary} strokeWidth={1.9} />}
                  label={article.title || t('studio.untitled', 'Sans titre')}
                  description={formatStudioDateTime(article.scheduledAt)}
                  right={<NativeBadge label={t('studio.kind_article', 'Article')} tone="brand" />}
                  onPress={() =>
                    router.push({
                      pathname: '/studio/articles/[id]',
                      params: { id: article.id },
                    } as Href)
                  }
                />
                {index < Math.min(scheduledArticles.length, 2) - 1 ||
                scheduledThoughts.length > 0 ? (
                  <NativeListSeparator />
                ) : null}
              </View>
            ))}

            {scheduledThoughts.slice(0, 2).map((thought, index) => (
              <View key={`sched-th-${thought.id}`}>
                <NativeListRow
                  leading={
                    <MessageSquare size={17} color={palette.textSecondary} strokeWidth={1.9} />
                  }
                  label={thought.content}
                  description={formatStudioDateTime(thought.scheduledAt)}
                  right={<NativeBadge label={t('studio.kind_thought', 'Pensée')} tone="neutral" />}
                  onPress={() => router.push('/studio/agenda' as Href)}
                />
                {index < Math.min(scheduledThoughts.length, 2) - 1 ? <NativeListSeparator /> : null}
              </View>
            ))}

            <NativeListSeparator />
            <NativeListRow
              label={t('studio.see_all_content', 'Voir tous les articles')}
              right={<ChevronRight size={17} color={palette.textTertiary} strokeWidth={2} />}
              onPress={() => router.replace('/studio/articles' as Href)}
            />
          </View>
        )}
      </View>
    </Animated.ScrollView>
  );
}

export function StudioDashboardScreen() {
  const { palette } = useNativeTheme();
  const { publisherId, workspaceType, isCreator, isLoading, refetch } = useStudioWorkspace();

  return (
    <StudioScreenShell
      title={t('studio.title', 'Espace créateur')}
      useWorkspacePill
      scroll={false}
      headerRight={
        publisherId && isCreator ? (
          <LiquidElasticButton
            size={CHROME_METRICS.buttonSize}
            borderRadius={CHROME_METRICS.buttonRadius}
            accessibilityLabel={t('studio.shortcut_settings', 'Réglages')}
            onPress={() => {
              playHaptic('Light');
              router.push('/studio/settings' as Href);
            }}
            icon={
              <Settings size={CHROME_METRICS.iconSize - 1} color={palette.text} strokeWidth={2} />
            }
          />
        ) : undefined
      }
    >
      {isLoading ? (
        <View style={styles.statePad}>
          <NativeLoadingState label={t('studio.loading', 'Chargement du studio…')} />
        </View>
      ) : !publisherId ? (
        <View style={styles.statePad}>
          <NativeEmptyState
            title={t('studio.no_workspace_title', 'Aucune publication')}
            message={t(
              'studio.no_workspace_message',
              'Ce compte n’est rattaché à aucune publication. Impossible d’ouvrir le studio.'
            )}
            action={{
              label: t('studio.retry', 'Réessayer'),
              onPress: refetch,
              variant: 'secondary',
            }}
          />
        </View>
      ) : !isCreator ? (
        <View style={styles.statePad}>
          <NativeEmptyState
            title={t('studio.restricted_title', 'Espace auteur')}
            message={t(
              'studio.restricted_message',
              'L’espace créateur est réservé aux comptes créateurs et administrateurs.'
            )}
          />
        </View>
      ) : (
        <StudioHubContent publisherId={publisherId} workspaceType={workspaceType} />
      )}
    </StudioScreenShell>
  );
}

const styles = StyleSheet.create({
  pressed: {
    opacity: 0.68,
  },
  statePad: {
    paddingTop: Spacing.lg,
  },
  scrollContent: {
    paddingBottom: 120,
    gap: 0,
  },
  heroBlock: {
    paddingTop: 10,
    paddingBottom: 18,
    gap: 4,
  },
  heroMetric: {
    fontSize: 42,
    lineHeight: 48,
    fontWeight: '700',
    letterSpacing: -1.1,
  },
  statsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginHorizontal: -Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 14,
  },
  statPressable: {
    flex: 1,
  },
  statItem: {
    flex: 1,
    gap: 2,
    paddingHorizontal: 6,
  },
  statDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
  },
  shortcutRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingVertical: 18,
  },
  shortcutPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: NATIVE_RADII.pill,
    borderCurve: 'continuous',
  },
  shortcutLabel: {
    fontWeight: '600',
  },
  sectionBlock: {
    borderTopWidth: StyleSheet.hairlineWidth,
    marginHorizontal: -Spacing.md,
    paddingTop: 16,
    paddingBottom: 8,
  },
  sectionLabel: {
    paddingHorizontal: Spacing.md,
    paddingBottom: 6,
  },
  latestCard: {
    borderBottomWidth: 0,
    backgroundColor: 'transparent',
  },
  latestStats: {
    paddingHorizontal: Spacing.md,
    paddingBottom: 14,
  },
  emptyTodo: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
  },
});
