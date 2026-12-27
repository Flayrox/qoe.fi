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
  FileText,
  Mail,
  MessageSquare,
  Plus,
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
  NativeDropdownMenu,
  NativeEditorialCard,
  NativeEmptyState,
  NativeErrorState,
  NativeListRow,
  NativeListSection,
  NativeListSeparator,
  NativeLoadingState,
  NativeText,
  useNativeTheme,
  type NativeMenuAction,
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

function KpiCell({
  label,
  value,
  hint,
  onPress,
}: {
  label: string;
  value: string;
  hint?: string;
  onPress?: () => void;
}) {
  const { palette } = useNativeTheme();
  const content = (
    <View style={styles.kpiCell}>
      <NativeText variant="caption" tone="secondary" numberOfLines={1}>
        {label}
      </NativeText>
      <NativeText variant="title" color={palette.text} tabularNums numberOfLines={1}>
        {value}
      </NativeText>
      {hint ? (
        <NativeText variant="micro" tone="tertiary" numberOfLines={1}>
          {hint}
        </NativeText>
      ) : null}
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
      style={({ pressed }) => [styles.kpiPressable, pressed ? styles.pressed : null]}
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
      {/* Synthèse calme `creatorSurface` / `creatorBorder` (4 KPIs) */}
      <View
        style={[
          styles.kpiSurface,
          {
            backgroundColor: palette.creatorSurface,
            borderColor: palette.creatorBorder,
          },
        ]}
      >
        <View style={styles.kpiRow}>
          <KpiCell
            label={t('studio.stat_pageviews', 'Lectures 30 j')}
            value={formatStudioCount(data.pageviews30d ?? 0)}
            hint={t('studio.stat_visitors_hint', '{count} visiteurs', {
              count: formatStudioCount(data.visitors30d ?? 0),
            })}
            onPress={() => router.replace('/studio/analytics' as Href)}
          />
          <View style={[styles.kpiDividerV, { backgroundColor: palette.creatorBorder }]} />
          <KpiCell
            label={t('studio.stat_subscribers', 'Abonnés')}
            value={formatStudioCount(data.subscribersCount ?? 0)}
            hint={t('studio.stat_published_hint', '{count} publiés', {
              count: formatStudioCount(data.publishedCount ?? 0),
            })}
            onPress={() => router.replace('/studio/audience' as Href)}
          />
        </View>
        <View style={[styles.kpiDividerH, { backgroundColor: palette.creatorBorder }]} />
        <View style={styles.kpiRow}>
          <KpiCell
            label={t('studio.stat_premium', 'Payants')}
            value={formatStudioCount(data.premiumSubscribersCount ?? 0)}
            onPress={() => router.replace('/studio/audience' as Href)}
          />
          <View style={[styles.kpiDividerV, { backgroundColor: palette.creatorBorder }]} />
          <KpiCell
            label={t('studio.stat_revenue_short', 'Revenus')}
            value={formatStudioCurrency(data.mrrCents ?? 0)}
            onPress={() => router.push('/studio/revenue' as Href)}
          />
        </View>
      </View>

      {/* 4 raccourcis directs compacts (les autres surfaces vivent dans la sidebar Studio) */}
      <View style={styles.shortcutGrid}>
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
                styles.shortcutTile,
                {
                  backgroundColor: pressed ? palette.surfaceSelected : palette.card,
                  borderColor: palette.border,
                },
              ]}
            >
              <View style={[styles.shortcutIcon, { backgroundColor: palette.primarySoft }]}>
                <Icon size={17} color={palette.primary} strokeWidth={2} />
              </View>
              <NativeText variant="caption" numberOfLines={1} style={styles.shortcutLabel}>
                {item.label}
              </NativeText>
            </Pressable>
          );
        })}
      </View>

      {/* Dernier article publié */}
      {latest ? (
        <View style={styles.sectionBlock}>
          <NativeText variant="overline" tone="secondary" style={styles.sectionHeader}>
            {t('studio.latest_title', 'Dernier article publié').toLocaleUpperCase()}
          </NativeText>
          <View
            style={[
              styles.editorialWrap,
              { borderColor: palette.border, backgroundColor: palette.card },
            ]}
          >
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
            <View style={[styles.latestStats, { borderTopColor: palette.border }]}>
              <NativeText variant="caption" tone="secondary" tabularNums>
                {t('studio.latest_bookmarks', '{count} signets', {
                  count: formatStudioCount(latest._count?.bookmarks ?? 0),
                })}
              </NativeText>
              <NativeText variant="caption" tone="tertiary">
                ·
              </NativeText>
              <NativeText variant="caption" tone="secondary" tabularNums>
                {t('studio.latest_highlights', '{count} surlignages', {
                  count: formatStudioCount(latest._count?.highlights ?? 0),
                })}
              </NativeText>
            </View>
          </View>
        </View>
      ) : null}

      {/* File « À traiter » */}
      <NativeListSection
        title={t('studio.todo_title', 'À traiter')}
        footnote={
          todoCount === 0
            ? t(
                'studio.todo_empty',
                'Rien en attente : vos brouillons et programmations sont à jour.'
              )
            : undefined
        }
      >
        {drafts.slice(0, 3).map((article, index) => (
          <View key={`draft-${article.id}`}>
            <NativeListRow
              leading={
                <View style={[styles.rowIconWrap, { backgroundColor: palette.surfaceElevated }]}>
                  <FileEdit size={16} color={palette.textSecondary} strokeWidth={2} />
                </View>
              }
              label={article.title || t('studio.untitled', 'Sans titre')}
              description={t('studio.updated_on', 'Modifié le {date}', {
                date: formatStudioDay(article.updatedAt),
              })}
              right={<NativeBadge label={t('studio.status_draft', 'Brouillon')} tone="warning" />}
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
              leading={
                <View style={[styles.rowIconWrap, { backgroundColor: palette.primarySoft }]}>
                  <Clock size={16} color={palette.primary} strokeWidth={2} />
                </View>
              }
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
            {index < Math.min(scheduledArticles.length, 2) - 1 || scheduledThoughts.length > 0 ? (
              <NativeListSeparator />
            ) : null}
          </View>
        ))}

        {scheduledThoughts.slice(0, 2).map((thought, index) => (
          <View key={`sched-th-${thought.id}`}>
            <NativeListRow
              leading={
                <View style={[styles.rowIconWrap, { backgroundColor: palette.surfaceElevated }]}>
                  <MessageSquare size={16} color={palette.textSecondary} strokeWidth={2} />
                </View>
              }
              label={thought.content}
              description={formatStudioDateTime(thought.scheduledAt)}
              right={<NativeBadge label={t('studio.kind_thought', 'Pensée')} tone="neutral" />}
              onPress={() => router.push('/studio/agenda' as Href)}
            />
            {index < Math.min(scheduledThoughts.length, 2) - 1 ? <NativeListSeparator /> : null}
          </View>
        ))}

        {todoCount > 0 ? (
          <>
            <NativeListSeparator />
            <NativeListRow
              label={t('studio.see_all_content', 'Voir tout le contenu')}
              right={<ChevronRight size={17} color={palette.textTertiary} strokeWidth={2} />}
              onPress={() => router.replace('/studio/articles' as Href)}
            />
          </>
        ) : null}
      </NativeListSection>
    </Animated.ScrollView>
  );
}

export function StudioDashboardScreen() {
  const { palette } = useNativeTheme();
  const { publisherId, workspaceType, isCreator, isLoading, refetch } = useStudioWorkspace();

  const quickCreateActions = useMemo<NativeMenuAction[]>(
    () => [
      {
        id: 'article',
        title: t('studio.quick_new_article', 'Nouvel article'),
        icon: FileText,
        sfSymbol: 'doc.badge.plus',
      },
      {
        id: 'newsletter',
        title: t('studio.quick_new_newsletter', 'Nouvelle newsletter'),
        icon: Mail,
        sfSymbol: 'envelope.badge',
      },
      {
        id: 'thought',
        title: t('studio.quick_new_thought', 'Nouvelle pensée'),
        icon: MessageSquare,
        sfSymbol: 'square.and.pencil',
      },
    ],
    []
  );

  const handleQuickCreate = (actionId: string) => {
    if (actionId === 'article') {
      router.push('/studio/articles/new' as Href);
    } else if (actionId === 'newsletter') {
      router.push('/studio/newsletters?compose=1' as Href);
    } else if (actionId === 'thought') {
      router.push('/compose' as Href);
    }
  };

  return (
    <StudioScreenShell
      title={t('studio.title', 'Espace créateur')}
      useWorkspacePill
      scroll={false}
      headerRight={
        publisherId && isCreator ? (
          <NativeDropdownMenu
            title={t('studio.quick_create_title', 'Créer')}
            actions={quickCreateActions}
            onSelect={handleQuickCreate}
          >
            <LiquidElasticButton
              size={CHROME_METRICS.buttonSize}
              borderRadius={CHROME_METRICS.buttonRadius}
              accessibilityLabel={t('studio.quick_create_title', 'Créer')}
              icon={
                <Plus size={CHROME_METRICS.iconSize} color={palette.primary} strokeWidth={2.3} />
              }
            />
          </NativeDropdownMenu>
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
    opacity: 0.72,
  },
  statePad: {
    paddingTop: Spacing.lg,
  },
  scrollContent: {
    paddingBottom: 112,
    gap: Spacing.md,
  },
  kpiSurface: {
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  kpiRow: {
    flexDirection: 'row',
  },
  kpiPressable: {
    flex: 1,
  },
  kpiCell: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 2,
  },
  kpiDividerV: {
    width: StyleSheet.hairlineWidth,
  },
  kpiDividerH: {
    height: StyleSheet.hairlineWidth,
  },
  shortcutGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  shortcutTile: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  shortcutIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shortcutLabel: {
    fontWeight: '600',
  },
  sectionBlock: {
    gap: 8,
  },
  sectionHeader: {
    paddingHorizontal: 4,
  },
  editorialWrap: {
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  latestCard: {
    borderBottomWidth: 0,
    backgroundColor: 'transparent',
  },
  latestStats: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  rowIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
