// =====================================================================
// 🎛️ StudioDashboardScreen — Hub Créateur 4 pôles (unifié, sans indigo)
// =====================================================================
// Facette créateur de la même app Qoe : même fond OLED, même accent
// vermillon, cartes calmes `creatorSurface`/`creatorBorder`, pilule
// d'espace `CreatorWorkspacePill`, menu rapide `+` et onglets 4 pôles
// (`Performance`, `Éditorial`, `Audience`, `Publication`) pilotés par
// le contrat RBAC `@qoe/config` (`CREATOR_HUB_PILLARS`).
// =====================================================================

import { useQuery } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import {
  ChevronRight,
  Clock,
  FileEdit,
  FileText,
  Mail,
  MessageSquare,
  Plus,
  Sparkles,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import {
  formatStudioCount,
  formatStudioCurrency,
  formatStudioDateTime,
  formatStudioDay,
} from './studio-format';
import { getCreatorHubPillars, getStudioNavIconKey } from './studio-nav';
import { STUDIO_NAV_ICONS } from './studio-nav-icons';
import { StudioScreenShell } from './studio-shell';
import {
  NATIVE_RADII,
  NativeBadge,
  NativeButton,
  NativeDropdownMenu,
  NativeEditorialCard,
  NativeEmptyState,
  NativeErrorState,
  NativeListRow,
  NativeListSection,
  NativeListSeparator,
  NativeLoadingState,
  NativeStickyTabs,
  NativeText,
  Toast,
  useNativeTheme,
  type NativeMenuAction,
} from '@/components/ui';
import { LiquidElasticButton } from '@/components/liquid-tab-bar/LiquidElasticButton';
import { Spacing } from '@/constants/theme';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import type { CreatorHubPillar, SurfaceDescriptor } from '@qoe/config/surfaces';

/** Routes prêtes dans le routeur mobile ; les autres sont marquées « Bientôt ». */
const AVAILABLE_MOBILE_ROUTES = new Set<string>([
  '/studio',
  '/studio/analytics',
  '/studio/articles',
  '/studio/articles/new',
  '/studio/agenda',
  '/studio/books',
  '/studio/comments',
  '/studio/developer',
  '/studio/assets',
  '/studio/categories',
  '/studio/audience',
  '/studio/newsletters',
  '/studio/revenue',
  '/studio/settings',
  '/studio/translate',
  '/studio/media-admin',
  '/studio/media-create',
]);

function SurfaceRow({
  surface,
  workspaceType,
  showDivider,
  description,
}: {
  surface: SurfaceDescriptor;
  workspaceType: 'PERSONAL' | 'MEDIA';
  showDivider: boolean;
  description?: string;
}) {
  const { palette } = useNativeTheme();
  const Icon = STUDIO_NAV_ICONS[getStudioNavIconKey(surface.iconName)];
  const isDeveloperInMedia = surface.path === '/studio/developer' && workspaceType === 'MEDIA';
  const targetPath = isDeveloperInMedia ? '/studio/media-admin?tab=api-keys' : surface.path;
  const isAvailable = AVAILABLE_MOBILE_ROUTES.has(surface.path) || isDeveloperInMedia;

  const handlePress = () => {
    playHaptic('Light');
    if (isAvailable) {
      router.push(targetPath as Href);
      return;
    }
    Toast.show(
      t('studio.hub_coming_soon_toast', '« {label} » arrive prochainement sur mobile.', {
        label: surface.defaultLabel,
      }),
      'info'
    );
  };

  return (
    <View>
      <NativeListRow
        leading={
          <View style={[styles.rowIconWrap, { backgroundColor: palette.primarySoft }]}>
            <Icon size={17} color={palette.primary} strokeWidth={2} />
          </View>
        }
        label={surface.defaultLabel}
        description={description}
        right={
          isAvailable ? (
            <ChevronRight size={17} color={palette.textTertiary} strokeWidth={2} />
          ) : (
            <NativeBadge label={t('studio.hub_soon', 'Bientôt')} tone="neutral" />
          )
        }
        onPress={handlePress}
        accessibilityLabel={surface.defaultLabel}
      />
      {showDivider ? <NativeListSeparator /> : null}
    </View>
  );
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
      style={({ pressed }) => [styles.kpiPressable, pressed ? { opacity: 0.7 } : null]}
    >
      {content}
    </Pressable>
  );
}

function PerformancePillar({
  publisherId,
  workspaceType,
  analyticsSurface,
}: {
  publisherId: string;
  workspaceType: 'PERSONAL' | 'MEDIA';
  analyticsSurface?: SurfaceDescriptor;
}) {
  const { palette } = useNativeTheme();
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['studio', 'dashboard', publisherId, workspaceType],
    queryFn: async () => {
      const res = await apiClient.getAnalyticsDashboard(publisherId, workspaceType);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  if (isPending) {
    return (
      <NativeLoadingState label={t('studio.dashboard_loading', 'Chargement des performances…')} />
    );
  }

  if (isError || !data) {
    return (
      <NativeErrorState
        message={
          error instanceof Error
            ? error.message
            : t('studio.dashboard_error', 'Impossible de charger le tableau de bord.')
        }
        onRetry={() => void refetch()}
        retryLabel={t('studio.retry', 'Réessayer')}
      />
    );
  }

  const drafts = data.draftArticles ?? [];
  const scheduledArticles = data.scheduledArticles ?? [];
  const scheduledThoughts = data.scheduledThoughts ?? [];
  const latest = data.latestPublishedArticle;
  const todoCount = drafts.length + scheduledArticles.length + scheduledThoughts.length;

  return (
    <View style={styles.pillarBody}>
      {/* Bloc synthèse calme `creatorSurface` / `creatorBorder` (4 KPIs) */}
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
          />
          <View style={[styles.kpiDividerV, { backgroundColor: palette.creatorBorder }]} />
          <KpiCell
            label={t('studio.stat_subscribers', 'Abonnés')}
            value={formatStudioCount(data.subscribersCount ?? 0)}
            hint={t('studio.stat_published_hint', '{count} publiés', {
              count: formatStudioCount(data.publishedCount ?? 0),
            })}
            onPress={() => router.push('/studio/audience' as Href)}
          />
        </View>
        <View style={[styles.kpiDividerH, { backgroundColor: palette.creatorBorder }]} />
        <View style={styles.kpiRow}>
          <KpiCell
            label={t('studio.stat_premium', 'Payants')}
            value={formatStudioCount(data.premiumSubscribersCount ?? 0)}
            onPress={() => router.push('/studio/audience' as Href)}
          />
          <View style={[styles.kpiDividerV, { backgroundColor: palette.creatorBorder }]} />
          <KpiCell
            label={t('studio.stat_revenue_short', 'Revenus')}
            value={formatStudioCurrency(data.mrrCents ?? 0)}
            onPress={() => router.push('/studio/revenue' as Href)}
          />
        </View>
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
              style={{ borderBottomWidth: 0, backgroundColor: 'transparent' }}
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

      {/* Section « À traiter » */}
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
      </NativeListSection>

      {/* Entrée Analytics détaillés */}
      {analyticsSurface ? (
        <NativeListSection title={t('studio.analytics_section', 'Statistiques')}>
          <SurfaceRow
            surface={analyticsSurface}
            workspaceType={workspaceType}
            showDivider={false}
            description={t(
              'studio.analytics_row_desc',
              'Courbes de lecture, sources de trafic et rétention'
            )}
          />
        </NativeListSection>
      ) : null}
    </View>
  );
}

function EditorialPillar({
  items,
  workspaceType,
}: {
  items: SurfaceDescriptor[];
  workspaceType: 'PERSONAL' | 'MEDIA';
}) {
  const coreItems = items.filter((item) => AVAILABLE_MOBILE_ROUTES.has(item.path));
  const toolItems = items.filter((item) => !AVAILABLE_MOBILE_ROUTES.has(item.path));

  const describeSurface = (path: string): string | undefined => {
    switch (path) {
      case '/studio/articles':
        return t('studio.shortcut_articles_desc', 'Publiés, brouillons et programmés');
      case '/studio/agenda':
        return t('studio.shortcut_agenda_desc', 'Programmation, idées et échéances');
      case '/studio/comments':
        return t('studio.shortcut_comments_desc', 'Modération par article');
      case '/studio/assets':
        return t('studio.shortcut_media_desc', 'Médiathèque et envois d’images');
      case '/studio/categories':
        return t('studio.shortcut_categories_desc', 'Créer et organiser les catégories');
      case '/studio/books':
        return t('studio.shortcut_books_desc', 'Compilation EPUB et recueils');
      case '/studio/translate':
        return t('studio.shortcut_translate_desc', 'Traduction assistée des articles');
      default:
        return undefined;
    }
  };

  return (
    <View style={styles.pillarBody}>
      {coreItems.length > 0 ? (
        <NativeListSection title={t('studio.pillar_editorial', 'Éditorial')}>
          {coreItems.map((surface, index) => (
            <SurfaceRow
              key={surface.id}
              surface={surface}
              workspaceType={workspaceType}
              showDivider={index < coreItems.length - 1}
              description={describeSurface(surface.path)}
            />
          ))}
        </NativeListSection>
      ) : null}

      {toolItems.length > 0 ? (
        <NativeListSection title={t('studio.tools_section', 'Outils')}>
          {toolItems.map((surface, index) => (
            <SurfaceRow
              key={surface.id}
              surface={surface}
              workspaceType={workspaceType}
              showDivider={index < toolItems.length - 1}
              description={describeSurface(surface.path)}
            />
          ))}
        </NativeListSection>
      ) : null}
    </View>
  );
}

function AudiencePillar({
  items,
  workspaceType,
}: {
  items: SurfaceDescriptor[];
  workspaceType: 'PERSONAL' | 'MEDIA';
}) {
  const describeSurface = (path: string): string | undefined => {
    switch (path) {
      case '/studio/audience':
        return t('studio.shortcut_audience_desc_v2', 'Abonnés gratuits, payants et filtres');
      case '/studio/newsletters':
        return t('studio.shortcut_newsletters_desc', 'Numéros, digest, programmation et clics');
      case '/studio/revenue':
        return t('studio.shortcut_revenue_desc', 'Gains, Stripe Connect et formules');
      default:
        return undefined;
    }
  };

  return (
    <View style={styles.pillarBody}>
      <NativeListSection title={t('studio.pillar_audience', 'Audience & Revenus')}>
        {items.map((surface, index) => (
          <SurfaceRow
            key={surface.id}
            surface={surface}
            workspaceType={workspaceType}
            showDivider={index < items.length - 1}
            description={describeSurface(surface.path)}
          />
        ))}
      </NativeListSection>
    </View>
  );
}

function PublicationPillar({
  items,
  workspaceType,
}: {
  items: SurfaceDescriptor[];
  workspaceType: 'PERSONAL' | 'MEDIA';
}) {
  const { palette } = useNativeTheme();
  const isMedia = workspaceType === 'MEDIA';

  const describeSurface = (path: string): string | undefined => {
    switch (path) {
      case '/studio/settings':
        return t('studio.shortcut_settings_desc', 'Profil, navigation, réseaux et domaine');
      case '/studio/media-admin':
        return t(
          'studio.shortcut_team_desc',
          'Membres, invitations, clés API et journal d’activité'
        );
      case '/studio/developer':
        return isMedia
          ? t('studio.shortcut_dev_media_desc', 'Clés API de la publication média')
          : t('studio.shortcut_dev_desc', 'Clés API, webhooks et OAuth');
      case '/studio/media-create':
        return t('studio.shortcut_media_create_desc', 'Nouvelle publication média et réglages');
      default:
        return undefined;
    }
  };

  const mainItems = items.filter((item) => item.path !== '/studio/media-create');

  return (
    <View style={styles.pillarBody}>
      {mainItems.length > 0 ? (
        <NativeListSection title={t('studio.pillar_publication', 'Publication & Équipe')}>
          {mainItems.map((surface, index) => (
            <SurfaceRow
              key={surface.id}
              surface={surface}
              workspaceType={workspaceType}
              showDivider={index < mainItems.length - 1}
              description={describeSurface(surface.path)}
            />
          ))}
        </NativeListSection>
      ) : null}

      {/* En espace personnel, carte dédiée calme pour créer une publication média */}
      {!isMedia ? (
        <View
          style={[
            styles.calloutCard,
            {
              backgroundColor: palette.creatorSurface,
              borderColor: palette.creatorBorder,
            },
          ]}
        >
          <View style={styles.calloutHeader}>
            <Sparkles size={18} color={palette.primary} strokeWidth={2} />
            <NativeText variant="subheading">
              {t('studio.media_cta_title', 'Créer une publication média')}
            </NativeText>
          </View>
          <NativeText variant="footnote" tone="secondary">
            {t(
              'studio.media_cta_desc',
              'Publiez à plusieurs avec des rôles dédiés (propriétaire, éditeur, rédacteur), un journal d’audit et des clés API partagées.'
            )}
          </NativeText>
          <NativeButton
            label={t('studio.shortcut_media_create', 'Créer un média')}
            variant="secondary"
            size="sm"
            onPress={() => router.push('/studio/media-create' as Href)}
          />
        </View>
      ) : (
        <NativeListSection title={t('studio.media_other_section', 'Nouvel espace')}>
          <NativeListRow
            leading={
              <View style={[styles.rowIconWrap, { backgroundColor: palette.primarySoft }]}>
                <Plus size={17} color={palette.primary} strokeWidth={2.2} />
              </View>
            }
            label={t('studio.shortcut_media_create', 'Créer un média')}
            description={t(
              'studio.shortcut_media_create_desc',
              'Nouvelle publication média et réglages'
            )}
            right={<ChevronRight size={17} color={palette.textTertiary} strokeWidth={2} />}
            onPress={() => router.push('/studio/media-create' as Href)}
          />
        </NativeListSection>
      )}
    </View>
  );
}

export function StudioDashboardScreen() {
  const { palette } = useNativeTheme();
  const { publisherId, workspaceType, selectedWorkspace, isCreator, isLoading, refetch } =
    useStudioWorkspace();
  const [selectedPillar, setSelectedPillar] = useState<CreatorHubPillar>('performance');

  const pillars = useMemo(
    () =>
      getCreatorHubPillars({
        workspaceType,
        role: selectedWorkspace?.role,
      }),
    [workspaceType, selectedWorkspace?.role]
  );

  // Garantit qu'un changement d'espace (ou de rôle média) ne reste jamais sur un pôle masqué.
  const activePillarKey: CreatorHubPillar = pillars.some((pillar) => pillar.key === selectedPillar)
    ? selectedPillar
    : (pillars[0]?.key ?? 'editorial');

  const activePillar = pillars.find((pillar) => pillar.key === activePillarKey);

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
              size={42}
              borderRadius={21}
              accessibilityLabel={t('studio.quick_create_title', 'Créer')}
              icon={<Plus size={20} color={palette.primary} strokeWidth={2.3} />}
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
        <View style={styles.flex}>
          <NativeStickyTabs<CreatorHubPillar>
            value={activePillarKey}
            onChange={(next) => {
              playHaptic('Selection');
              setSelectedPillar(next);
            }}
            tone="brand"
            scrollable={false}
            mode="label"
            items={pillars.map((pillar) => ({
              key: pillar.key,
              label: t(pillar.shortLabelKey, pillar.shortLabelFallback),
            }))}
            style={styles.tabs}
          />

          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {activePillarKey === 'performance' ? (
              <PerformancePillar
                publisherId={publisherId}
                workspaceType={workspaceType}
                analyticsSurface={activePillar?.items[0]}
              />
            ) : null}
            {activePillarKey === 'editorial' && activePillar ? (
              <EditorialPillar items={activePillar.items} workspaceType={workspaceType} />
            ) : null}
            {activePillarKey === 'audience' && activePillar ? (
              <AudiencePillar items={activePillar.items} workspaceType={workspaceType} />
            ) : null}
            {activePillarKey === 'publication' && activePillar ? (
              <PublicationPillar items={activePillar.items} workspaceType={workspaceType} />
            ) : null}
          </ScrollView>
        </View>
      )}
    </StudioScreenShell>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  statePad: {
    paddingTop: Spacing.lg,
  },
  tabs: {
    marginHorizontal: -Spacing.md,
  },
  scrollContent: {
    paddingTop: Spacing.md,
    paddingBottom: 96,
  },
  pillarBody: {
    gap: Spacing.lg,
  },
  kpiSurface: {
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  kpiRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  kpiPressable: {
    flex: 1,
  },
  kpiCell: {
    flex: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 2,
  },
  kpiDividerV: {
    width: StyleSheet.hairlineWidth,
  },
  kpiDividerH: {
    height: StyleSheet.hairlineWidth,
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
  latestStats: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  rowIconWrap: {
    width: 32,
    height: 32,
    borderRadius: NATIVE_RADII.sm,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  calloutCard: {
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 10,
  },
  calloutHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
