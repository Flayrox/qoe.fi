// =====================================================================
// 📰 WhatsNewScreen — Nouveautés & historique des versions (/whats-new)
// =====================================================================
// Reprend la structure éditoriale de apps/core/src/app/quoi-de-neuf :
// badges de catégorie, numéro de version, timeline verticale claire,
// filtres par type via NativeFilterChip et accès rapide au support.
// =====================================================================

import { localizedChangelogText, type ChangelogKind } from '@qoe/config/changelog';
import { router } from 'expo-router';
import { ChevronRight, LifeBuoy, Megaphone, Sparkles, Wrench } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  NativeBadge,
  NativeCard,
  NativeEmptyState,
  NativeFilterChip,
  NativeScreen,
  NativeText,
  useNativeTheme,
  type NativeBadgeTone,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

import {
  filterWhatsNewReleases,
  formatWhatsNewDate,
  getActiveWhatsNewLocale,
  getMobileWhatsNewReleases,
  getReleaseKindLabel,
  type WhatsNewFilter,
} from './whats-new-data';

function kindTone(kind: ChangelogKind): NativeBadgeTone {
  switch (kind) {
    case 'feature':
      return 'brand';
    case 'improvement':
      return 'info';
    case 'fix':
      return 'success';
    case 'announcement':
      return 'warning';
  }
}

export function WhatsNewScreen() {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const locale = getActiveWhatsNewLocale();
  const [filter, setFilter] = useState<WhatsNewFilter>('all');

  const allReleases = useMemo(() => getMobileWhatsNewReleases(), []);
  const filtered = useMemo(
    () => filterWhatsNewReleases(allReleases, filter),
    [allReleases, filter]
  );

  const filters: { key: WhatsNewFilter; label: string }[] = [
    { key: 'all', label: t('whats_new.filter_all', 'Tout') },
    { key: 'feature', label: t('whats_new.filter_feature', 'Nouveautés') },
    { key: 'improvement', label: t('whats_new.filter_improvement', 'Améliorations') },
    { key: 'fix', label: t('whats_new.filter_fix', 'Correctifs') },
    { key: 'announcement', label: t('whats_new.filter_announcement', 'Annonces') },
  ];

  const dotColor = (kind: ChangelogKind) => {
    switch (kind) {
      case 'feature':
        return palette.primary;
      case 'improvement':
        return palette.info;
      case 'fix':
        return palette.success;
      case 'announcement':
        return palette.warning;
    }
  };

  const kindIcon = (kind: ChangelogKind) => {
    switch (kind) {
      case 'feature':
        return <Sparkles size={12} color={palette.onPrimary} strokeWidth={2.2} />;
      case 'improvement':
        return <Wrench size={12} color={palette.onInfo} strokeWidth={2.2} />;
      case 'fix':
        return <Wrench size={12} color={palette.onSuccess} strokeWidth={2.2} />;
      case 'announcement':
        return <Megaphone size={12} color={palette.onWarning} strokeWidth={2.2} />;
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <CustomSubHeader
        title={t('whats_new.title', 'Quoi de neuf')}
        subtitle={t('whats_new.subtitle', 'Journal des versions')}
      />

      <NativeScreen
        scroll
        edges={['bottom']}
        padded
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 68 }]}
      >
        <View style={styles.intro}>
          <NativeText variant="editorialTitle">
            {t('whats_new.heading', 'Les dernières évolutions de Qoe')}
          </NativeText>
          <NativeText variant="footnote" tone="secondary">
            {t(
              'whats_new.description',
              'Nouveautés, améliorations et correctifs de l’application mobile et de la plateforme, datés et classés par version.'
            )}
          </NativeText>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {filters.map((item) => {
            const count =
              item.key === 'all'
                ? allReleases.length
                : allReleases.filter((entry) => entry.kind === item.key).length;
            if (item.key !== 'all' && count === 0) return null;
            return (
              <NativeFilterChip
                key={item.key}
                label={item.label}
                count={count}
                selected={filter === item.key}
                onPress={() => {
                  playHaptic('Selection');
                  setFilter(item.key);
                }}
              />
            );
          })}
        </ScrollView>

        {filtered.length === 0 ? (
          <NativeEmptyState
            compact
            message={t('whats_new.empty', 'Aucune entrée pour cette catégorie.')}
          />
        ) : (
          <View style={styles.timeline}>
            {filtered.map((entry, index) => {
              const isLast = index === filtered.length - 1;
              return (
                <View key={entry.id} style={styles.timelineItem}>
                  <View style={styles.railCol}>
                    <View
                      style={[
                        styles.dot,
                        {
                          backgroundColor: dotColor(entry.kind),
                          borderColor: palette.background,
                        },
                      ]}
                    />
                    {!isLast ? (
                      <View style={[styles.railLine, { backgroundColor: palette.border }]} />
                    ) : null}
                  </View>

                  <NativeCard variant="outlined" padding="md" style={styles.entryCard}>
                    <View style={styles.entryMeta}>
                      <NativeBadge
                        label={getReleaseKindLabel(entry.kind, locale)}
                        tone={kindTone(entry.kind)}
                        icon={kindIcon(entry.kind)}
                        size="sm"
                      />
                      {entry.version ? (
                        <NativeBadge label={entry.version} tone="outline" size="sm" />
                      ) : null}
                      <NativeText variant="micro" tone="tertiary" style={styles.dateText}>
                        {formatWhatsNewDate(entry.date, locale)}
                      </NativeText>
                    </View>

                    <NativeText variant="subheading">
                      {localizedChangelogText(entry.title, locale)}
                    </NativeText>
                    <NativeText variant="footnote" tone="secondary">
                      {localizedChangelogText(entry.summary, locale)}
                    </NativeText>

                    {entry.highlights.length > 0 ? (
                      <View style={[styles.highlights, { borderTopColor: palette.border }]}>
                        {entry.highlights.map((highlight) => {
                          const text = localizedChangelogText(highlight, locale);
                          return (
                            <View key={text} style={styles.highlightRow}>
                              <View
                                style={[styles.bullet, { backgroundColor: palette.textTertiary }]}
                              />
                              <NativeText variant="footnote" style={styles.highlightText}>
                                {text}
                              </NativeText>
                            </View>
                          );
                        })}
                      </View>
                    ) : null}
                  </NativeCard>
                </View>
              );
            })}
          </View>
        )}

        <NativeCard
          variant="outlined"
          padding="md"
          onPress={() => {
            playHaptic('Light');
            router.push('/support');
          }}
          style={styles.supportCard}
        >
          <View style={[styles.supportIcon, { backgroundColor: palette.primarySoft }]}>
            <LifeBuoy size={18} color={palette.primary} strokeWidth={2} />
          </View>
          <View style={styles.highlightText}>
            <NativeText variant="bodyStrong">
              {t('whats_new.support_title', 'Une question ou un retour ?')}
            </NativeText>
            <NativeText variant="caption" tone="secondary">
              {t('whats_new.support_desc', 'Consultez l’aide ou ouvrez un ticket support.')}
            </NativeText>
          </View>
          <ChevronRight size={18} color={palette.textTertiary} strokeWidth={2} />
        </NativeCard>
      </NativeScreen>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    paddingBottom: Spacing.xl,
    gap: Spacing.three,
  },
  intro: {
    gap: Spacing.one,
  },
  filterRow: {
    gap: Spacing.two,
    paddingVertical: 2,
  },
  timeline: {
    gap: 0,
  },
  timelineItem: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: Spacing.two,
  },
  railCol: {
    width: 16,
    alignItems: 'center',
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    marginTop: 18,
    zIndex: 2,
  },
  railLine: {
    flex: 1,
    width: StyleSheet.hairlineWidth + 1,
    marginTop: 2,
  },
  entryCard: {
    flex: 1,
    marginBottom: Spacing.three,
    gap: Spacing.two,
  },
  entryMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  dateText: {
    marginLeft: 'auto',
  },
  highlights: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.two,
    gap: 6,
  },
  highlightRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
  },
  bullet: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginTop: 8,
    flexShrink: 0,
  },
  highlightText: {
    flex: 1,
    minWidth: 0,
  },
  supportCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  supportIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
