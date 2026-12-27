// =====================================================================
// 👥 StudioAudienceScreen — abonnés & filtres (scindé de Newsletters)
// =====================================================================
// GET /v1/analytics/audience/subscribers?publisherId=
// Synthèse `creatorSurface`/`creatorBorder` en `tabular-nums`, recherche
// instantanée `NativeSearchPill`, filtres `NativeFilterChip`, et raccourci
// direct vers `/studio/newsletters`.
// =====================================================================

import { useQuery } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { ChevronRight, Mail, Wallet } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { formatStudioCount, formatStudioCurrency, formatStudioDay } from './studio-format';
import { StudioScreenShell } from './studio-shell';
import {
  NATIVE_RADII,
  NativeBadge,
  NativeEmptyState,
  NativeErrorState,
  NativeFilterChip,
  NativeListRow,
  NativeListSection,
  NativeListSeparator,
  NativeLoadingState,
  NativeSearchPill,
  NativeText,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

type SubscriberFilter = 'all' | 'active' | 'premium' | 'inactive';

function AudienceContent({ publisherId }: { publisherId: string }) {
  const { palette } = useNativeTheme();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<SubscriberFilter>('all');

  const subscribersQuery = useQuery({
    queryKey: ['studio', 'audience', 'subscribers', publisherId],
    queryFn: async () => {
      const res = await apiClient.getSubscribers(publisherId);
      if (!res.ok) throw new Error(res.error);
      return res.data.subscribers ?? [];
    },
  });

  const subscribers = useMemo(() => subscribersQuery.data ?? [], [subscribersQuery.data]);

  const counts = useMemo(
    () => ({
      all: subscribers.length,
      active: subscribers.filter((sub) => sub.isActive).length,
      premium: subscribers.filter((sub) => sub.isActive && sub.isPremium).length,
      inactive: subscribers.filter((sub) => !sub.isActive).length,
      ltvCents: subscribers
        .filter((sub) => sub.isActive)
        .reduce((sum, sub) => sum + (sub.ltvCents ?? 0), 0),
    }),
    [subscribers]
  );

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subscribers.filter((sub) => {
      if (filter === 'active' && !sub.isActive) return false;
      if (filter === 'premium' && !(sub.isActive && sub.isPremium)) return false;
      if (filter === 'inactive' && sub.isActive) return false;
      if (q && !sub.email.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [subscribers, filter, search]);

  if (subscribersQuery.isPending) {
    return <NativeLoadingState label={t('studio.audience_loading', 'Chargement des abonnés…')} />;
  }

  if (subscribersQuery.isError) {
    return (
      <NativeErrorState
        message={
          subscribersQuery.error instanceof Error
            ? subscribersQuery.error.message
            : t('studio.audience_error', 'Impossible de charger les abonnés.')
        }
        onRetry={() => void subscribersQuery.refetch()}
        retryLabel={t('studio.retry', 'Réessayer')}
      />
    );
  }

  const chips: { key: SubscriberFilter; label: string; count: number }[] = [
    { key: 'all', label: t('studio.filter_all', 'Tous'), count: counts.all },
    { key: 'active', label: t('studio.audience_active_plural', 'Actifs'), count: counts.active },
    {
      key: 'premium',
      label: t('studio.audience_premium_plural', 'Payants'),
      count: counts.premium,
    },
    {
      key: 'inactive',
      label: t('studio.audience_inactive_plural', 'Inactifs'),
      count: counts.inactive,
    },
  ];

  return (
    <>
      {/* Synthèse calme `creatorSurface` / `creatorBorder` */}
      <View
        style={[
          styles.kpiSurface,
          { backgroundColor: palette.creatorSurface, borderColor: palette.creatorBorder },
        ]}
      >
        <View style={styles.kpiRow}>
          <View style={styles.kpiCell}>
            <NativeText variant="caption" tone="secondary">
              {t('studio.audience_stat_total', 'Abonnés')}
            </NativeText>
            <NativeText variant="title" tabularNums>
              {formatStudioCount(counts.all)}
            </NativeText>
          </View>
          <View style={[styles.kpiDividerV, { backgroundColor: palette.creatorBorder }]} />
          <View style={styles.kpiCell}>
            <NativeText variant="caption" tone="secondary">
              {t('studio.audience_stat_active', 'Actifs')}
            </NativeText>
            <NativeText variant="title" tabularNums>
              {formatStudioCount(counts.active)}
            </NativeText>
          </View>
        </View>
        <View style={[styles.kpiDividerH, { backgroundColor: palette.creatorBorder }]} />
        <View style={styles.kpiRow}>
          <View style={styles.kpiCell}>
            <NativeText variant="caption" tone="secondary">
              {t('studio.audience_stat_premium', 'Payants actifs')}
            </NativeText>
            <NativeText variant="title" tabularNums>
              {formatStudioCount(counts.premium)}
            </NativeText>
          </View>
          <View style={[styles.kpiDividerV, { backgroundColor: palette.creatorBorder }]} />
          <View style={styles.kpiCell}>
            <NativeText variant="caption" tone="secondary">
              {t('studio.audience_stat_ltv_short', 'Valeur (LTV)')}
            </NativeText>
            <NativeText variant="title" tabularNums>
              {formatStudioCurrency(counts.ltvCents)}
            </NativeText>
          </View>
        </View>
      </View>

      {/* Raccourcis vers Newsletters et Revenus */}
      <NativeListSection>
        <NativeListRow
          leading={
            <View style={[styles.rowIconWrap, { backgroundColor: palette.primarySoft }]}>
              <Mail size={17} color={palette.primary} strokeWidth={2} />
            </View>
          }
          label={t('studio.newsletters_title', 'Newsletters')}
          description={t(
            'studio.shortcut_newsletters_desc',
            'Numéros, digest, programmation et clics'
          )}
          right={<ChevronRight size={17} color={palette.textTertiary} strokeWidth={2} />}
          onPress={() => router.push('/studio/newsletters' as Href)}
        />
        <NativeListSeparator />
        <NativeListRow
          leading={
            <View style={[styles.rowIconWrap, { backgroundColor: palette.surfaceElevated }]}>
              <Wallet size={17} color={palette.text} strokeWidth={2} />
            </View>
          }
          label={t('studio.revenue_title', 'Revenus')}
          description={t('studio.revenue_subtitle', 'Gains, Stripe et formules')}
          right={<ChevronRight size={17} color={palette.textTertiary} strokeWidth={2} />}
          onPress={() => router.push('/studio/revenue' as Href)}
        />
      </NativeListSection>

      {/* Recherche + filtres 1 ligne */}
      <NativeSearchPill
        value={search}
        onChangeText={setSearch}
        placeholder={t('studio.audience_search_placeholder', 'Rechercher un abonné (e-mail)')}
        clearAccessibilityLabel={t('studio.clear', 'Effacer')}
        cancelLabel={t('common.cancel', 'Annuler')}
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipsScroll}
        contentContainerStyle={styles.chipsRow}
      >
        {chips.map((chip) => (
          <NativeFilterChip
            key={chip.key}
            label={chip.label}
            count={chip.count}
            selected={filter === chip.key}
            tone="monochrome"
            onPress={() => {
              playHaptic('Selection');
              setFilter(chip.key);
            }}
          />
        ))}
      </ScrollView>

      {visible.length === 0 ? (
        <NativeEmptyState
          title={t('studio.audience_subscribers_empty_title', 'Aucun résultat')}
          message={
            subscribers.length === 0
              ? t('studio.audience_subscribers_empty', 'Aucun abonné pour le moment.')
              : t(
                  'studio.audience_filter_empty',
                  'Aucun abonné ne correspond à votre recherche ou à ce filtre.'
                )
          }
        />
      ) : (
        <NativeListSection
          title={t('studio.audience_subscribers_list', 'Liste des abonnés')}
          footnote={t('studio.audience_count_footnote', '{count} abonné(s) affiché(s)', {
            count: String(visible.length),
          })}
        >
          {visible.map((sub, index) => (
            <View key={sub.id}>
              <NativeListRow
                label={sub.email}
                description={t('studio.audience_since', 'Abonné depuis le {date}', {
                  date: formatStudioDay(sub.createdAt),
                })}
                right={
                  <View style={styles.badges}>
                    {sub.isPremium ? (
                      <NativeBadge label={t('studio.audience_premium', 'Payant')} tone="brand" />
                    ) : null}
                    <NativeBadge
                      label={
                        sub.isActive
                          ? t('studio.audience_active', 'Actif')
                          : t('studio.audience_inactive', 'Inactif')
                      }
                      tone={sub.isActive ? 'success' : 'neutral'}
                    />
                  </View>
                }
                accessibilityLabel={sub.email}
              />
              {index < visible.length - 1 ? <NativeListSeparator /> : null}
            </View>
          ))}
        </NativeListSection>
      )}
    </>
  );
}

export function StudioAudienceScreen() {
  const { publisherId, isCreator, isLoading, refetch } = useStudioWorkspace();
  const allowed = Boolean(publisherId) && isCreator;

  return (
    <StudioScreenShell
      title={t('studio.audience_title', 'Abonnés')}
      subtitle={t('studio.audience_subtitle_v2', 'Gratuits et payants')}
    >
      {isLoading ? (
        <NativeLoadingState label={t('studio.loading', 'Chargement du studio…')} />
      ) : !publisherId ? (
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
      ) : !isCreator ? (
        <NativeEmptyState
          title={t('studio.restricted_title', 'Espace auteur')}
          message={t(
            'studio.restricted_message',
            'Le studio est réservé aux comptes créateurs et administrateurs.'
          )}
        />
      ) : null}
      {allowed && publisherId ? <AudienceContent publisherId={publisherId} /> : null}
    </StudioScreenShell>
  );
}

const styles = StyleSheet.create({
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
  rowIconWrap: {
    width: 32,
    height: 32,
    borderRadius: NATIVE_RADII.sm,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipsScroll: {
    marginHorizontal: -Spacing.md,
    flexGrow: 0,
  },
  chipsRow: {
    paddingHorizontal: Spacing.md,
    gap: 8,
  },
  badges: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
  },
});
