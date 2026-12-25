// =====================================================================
// 🔒 ProfileCreatorCard — Carte Créateur inline « Privé pour vous »
// =====================================================================
// Affichée uniquement sur son propre profil lorsque le compte possède
// des droits créateur (`isOwn && isCreator`).
// - Fond `palette.creatorSurface` + bordure `palette.creatorBorder`
//   (palette unifiée Qoe, accent vermillon uniquement).
// - En-tête cadenas discret + badge workspace actif si multi-workspaces.
// - 1 ligne de 3 métriques vivantes (30 j) en `tabular-nums` via
//   `apiClient.getAnalyticsDashboard` : Lectures · Abonnés · Revenus.
// - 1 rangée de 3 raccourcis `NativeFilterChip` : Brouillons / Agenda /
//   Tout gérer ›.
// =====================================================================

import { useQuery } from '@tanstack/react-query';
import { getI18n } from '@qoe/i18n/core';
import { router } from 'expo-router';
import { CalendarDays, ChevronRight, FileText, Lock } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { NATIVE_RADII, NativeFilterChip, NativeText, useNativeTheme } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { formatProfileMetric, formatRevenueMetric } from '@/features/profile/profile-helpers';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

export function ProfileCreatorCard() {
  const { palette } = useNativeTheme();
  const locale = getI18n().locale || 'fr';
  const { publisherId, workspaceType, workspaces, selectedWorkspace, isCreator } =
    useStudioWorkspace();

  const dashboardQuery = useQuery({
    queryKey: ['studio', 'dashboard', publisherId, workspaceType],
    queryFn: async () => {
      if (!publisherId) throw new Error('missing_publisher');
      const res = await apiClient.getAnalyticsDashboard(publisherId, workspaceType);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    enabled: Boolean(isCreator && publisherId),
    staleTime: 60_000,
  });

  if (!isCreator || !publisherId) {
    return null;
  }

  const data = dashboardQuery.data;
  const viewsLabel = data ? formatProfileMetric(data.pageviews30d, locale) : '—';
  const subscribersLabel = data ? formatProfileMetric(data.subscribersCount, locale) : '—';
  const revenueLabel = data ? formatRevenueMetric(data.mrrCents, locale) : '—';
  const hasMultipleWorkspaces = workspaces.length > 1;
  const workspaceBadge =
    selectedWorkspace?.name || selectedWorkspace?.slug || t('profile.creator_workspace', 'Actif');

  const openStudio = () => {
    playHaptic('Light');
    router.push('/studio');
  };

  const openDrafts = () => {
    playHaptic('Light');
    router.push('/studio/articles');
  };

  const openAgenda = () => {
    playHaptic('Light');
    router.push('/studio/agenda');
  };

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: palette.creatorSurface,
          borderColor: palette.creatorBorder,
        },
      ]}
    >
      {/* ─── En-tête discret : cadenas + label privé + workspace actif ─── */}
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <Lock size={13} color={palette.textSecondary} strokeWidth={2} />
          <NativeText variant="caption" tone="secondary" numberOfLines={1} style={styles.title}>
            {t('profile.creator_private_header', 'Espace créateur · Privé pour vous')}
          </NativeText>
        </View>
        {hasMultipleWorkspaces ? (
          <View
            style={[
              styles.workspaceBadge,
              {
                backgroundColor: palette.card,
                borderColor: palette.creatorBorder,
              },
            ]}
          >
            <NativeText variant="micro" color={palette.text} numberOfLines={1} scale={false}>
              {workspaceBadge}
            </NativeText>
          </View>
        ) : null}
      </View>

      {/* ─── 3 métriques vivantes (30 j) en tabular-nums → tap ouvre /studio ─── */}
      <Pressable
        onPress={openStudio}
        accessibilityRole="button"
        accessibilityLabel={t('profile.creator_metrics_cta', 'Ouvrir l’espace créateur')}
        style={({ pressed }) => [styles.metricsRow, pressed ? styles.metricsPressed : null]}
      >
        <View style={styles.metricCell}>
          <NativeText variant="heading" tabularNums numberOfLines={1}>
            {viewsLabel}
          </NativeText>
          <NativeText variant="micro" tone="secondary" numberOfLines={1}>
            {t('profile.creator_metric_views', 'Lectures (30 j)')}
          </NativeText>
        </View>

        <View style={[styles.metricDivider, { backgroundColor: palette.creatorBorder }]} />

        <View style={styles.metricCell}>
          <NativeText variant="heading" tabularNums numberOfLines={1}>
            {subscribersLabel}
          </NativeText>
          <NativeText variant="micro" tone="secondary" numberOfLines={1}>
            {t('profile.creator_metric_subscribers', 'Abonnés')}
          </NativeText>
        </View>

        <View style={[styles.metricDivider, { backgroundColor: palette.creatorBorder }]} />

        <View style={styles.metricCell}>
          <NativeText variant="heading" tabularNums numberOfLines={1}>
            {revenueLabel}
          </NativeText>
          <NativeText variant="micro" tone="secondary" numberOfLines={1}>
            {t('profile.creator_metric_revenue', 'Revenus')}
          </NativeText>
        </View>
      </Pressable>

      {/* ─── 3 raccourcis pills : Brouillons · Agenda · Tout gérer › ─── */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsRow}
      >
        <NativeFilterChip
          label={t('profile.creator_drafts', 'Brouillons')}
          icon={<FileText size={14} color={palette.text} strokeWidth={1.85} />}
          onPress={openDrafts}
          accessibilityLabel={t('profile.creator_drafts', 'Brouillons')}
        />
        <NativeFilterChip
          label={t('profile.creator_agenda', 'Agenda')}
          icon={<CalendarDays size={14} color={palette.text} strokeWidth={1.85} />}
          onPress={openAgenda}
          accessibilityLabel={t('profile.creator_agenda', 'Agenda')}
        />
        <NativeFilterChip
          label={t('profile.creator_manage_all', 'Tout gérer')}
          icon={<ChevronRight size={14} color={palette.primary} strokeWidth={2.1} />}
          tone="brand"
          selected
          onPress={openStudio}
          accessibilityLabel={t('profile.creator_manage_all', 'Tout gérer')}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  title: {
    flexShrink: 1,
  },
  workspaceBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: NATIVE_RADII.pill,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 120,
    flexShrink: 0,
  },
  metricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
  },
  metricsPressed: {
    opacity: 0.72,
  },
  metricCell: {
    flex: 1,
    alignItems: 'flex-start',
    gap: 2,
    minWidth: 0,
  },
  metricDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
    marginHorizontal: Spacing.two,
  },
  chipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingTop: 2,
  },
});
