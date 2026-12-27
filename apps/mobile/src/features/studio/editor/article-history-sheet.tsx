// =====================================================================
// 🕘 article-history-sheet.tsx — Versions & journal d'un article
// =====================================================================
// Sheet éditoriale OLED ultra-simple : deux onglets (`Versions` | `Journal`)
// branchés directement sur GET /v1/articles/{id}/snapshots, POST .../restore
// et GET /v1/articles/{id}/events. Aperçu inline sans modale imbriquée.
// =====================================================================

import type { ArticleEventItem, ArticleSnapshotItem, StudioArticle } from '@qoe/sdk/mobile';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { History, RotateCcw } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import {
  NATIVE_SPACING,
  NativeBadge,
  NativeButton,
  NativeEmptyState,
  NativeErrorState,
  NativeLoadingState,
  NativeSheet,
  NativeStickyTabs,
  NativeText,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { formatStudioDateTime, formatStudioRelative } from '@/features/studio/studio-format';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

import { articleEventLabel, snapshotReasonLabel } from './article-editor-helpers';

type HistoryTabKey = 'versions' | 'events';

export interface ArticleHistorySheetProps {
  visible: boolean;
  articleId: string;
  bottomInset: number;
  onClose: () => void;
  onRestored: (article: StudioArticle) => void;
}

export function ArticleHistorySheet({
  visible,
  articleId,
  bottomInset,
  onClose,
  onRestored,
}: ArticleHistorySheetProps) {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<HistoryTabKey>('versions');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const snapshotsQuery = useQuery({
    queryKey: ['studio', 'article', articleId, 'snapshots'],
    enabled: visible && Boolean(articleId),
    queryFn: async () => {
      const res = await apiClient.listArticleSnapshots(articleId);
      if (!res.ok) throw new Error(res.error);
      return res.data ?? [];
    },
  });

  const eventsQuery = useQuery({
    queryKey: ['studio', 'article', articleId, 'events'],
    enabled: visible && Boolean(articleId),
    queryFn: async () => {
      const res = await apiClient.listArticleEvents(articleId, 100);
      if (!res.ok) throw new Error(res.error);
      return res.data ?? [];
    },
  });

  const snapshots = snapshotsQuery.data ?? [];
  const events = eventsQuery.data ?? [];

  function confirmRestore(snapshot: ArticleSnapshotItem) {
    if (restoringId) return;
    Alert.alert(
      t('studio.snapshot_restore_title', 'Restaurer cette version ?'),
      t(
        'studio.snapshot_restore_message',
        'Votre texte actuel sera sauvegardé automatiquement avant la restauration.'
      ),
      [
        { text: t('common.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('studio.snapshot_restore_cta', 'Restaurer'),
          onPress: () => void runRestore(snapshot.id),
        },
      ]
    );
  }

  async function runRestore(snapshotId: string) {
    setRestoringId(snapshotId);
    try {
      const res = await apiClient.restoreArticleSnapshot(articleId, snapshotId);
      if (!res.ok) throw new Error(res.error);

      const refreshedRes = await apiClient.getStudioArticle(articleId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['studio', 'article', articleId] }),
        queryClient.invalidateQueries({
          queryKey: ['studio', 'article', articleId, 'snapshots'],
        }),
        queryClient.invalidateQueries({ queryKey: ['studio', 'article', articleId, 'events'] }),
      ]);

      playHaptic('Success');
      if (refreshedRes.ok && refreshedRes.data) {
        queryClient.setQueryData(['studio', 'article', articleId], refreshedRes.data);
        onRestored(refreshedRes.data);
      }
      Toast.show(t('studio.snapshot_restored_ok', 'Version restaurée.'), 'success');
      onClose();
    } catch (err) {
      Toast.show(
        err instanceof Error
          ? err.message
          : t('studio.snapshot_restore_error', 'Restauration impossible.'),
        'error'
      );
    } finally {
      setRestoringId(null);
    }
  }

  return (
    <NativeSheet
      visible={visible}
      onClose={onClose}
      title={t('studio.history_title', 'Versions & journal')}
      bottomInset={bottomInset}
      cancelLabel={t('common.cancel', 'Annuler')}
      closeAccessibilityLabel={t('common.close', 'Fermer')}
    >
      <View style={styles.container}>
        <NativeStickyTabs
          items={[
            { key: 'versions', label: t('studio.history_tab_versions', 'Versions') },
            { key: 'events', label: t('studio.history_tab_events', 'Journal') },
          ]}
          value={tab}
          onChange={(next) => {
            playHaptic('Selection');
            setTab(next);
          }}
          tone="monochrome"
          scrollable={false}
        />

        {tab === 'versions' ? (
          snapshotsQuery.isPending ? (
            <NativeLoadingState label={t('studio.history_loading', 'Chargement…')} />
          ) : snapshotsQuery.isError ? (
            <NativeErrorState
              message={t('studio.history_snapshots_error', 'Impossible de charger les versions.')}
              onRetry={() => void snapshotsQuery.refetch()}
              retryLabel={t('common.retry', 'Réessayer')}
            />
          ) : snapshots.length === 0 ? (
            <NativeEmptyState
              icon={<History size={22} color={palette.textTertiary} strokeWidth={1.8} />}
              title={t('studio.history_versions_empty_title', 'Aucune version')}
              message={t(
                'studio.history_versions_empty_message',
                'Les versions sont enregistrées automatiquement à chaque étape clé.'
              )}
            />
          ) : (
            <View style={[styles.list, { borderColor: palette.border }]}>
              {snapshots.map((snapshot, index) => {
                const expanded = expandedId === snapshot.id;
                const author =
                  snapshot.actorName ||
                  (snapshot.actorUsername ? `@${snapshot.actorUsername}` : null) ||
                  t('studio.history_system', 'Automatique');
                const previewText = expanded
                  ? snapshot.content
                  : snapshot.content.replace(/\s+/g, ' ').trim().slice(0, 140);

                return (
                  <View
                    key={snapshot.id}
                    style={[
                      styles.row,
                      index > 0
                        ? {
                            borderTopWidth: StyleSheet.hairlineWidth,
                            borderTopColor: palette.border,
                          }
                        : null,
                    ]}
                  >
                    <Pressable
                      onPress={() => {
                        playHaptic('Selection');
                        setExpandedId(expanded ? null : snapshot.id);
                      }}
                      style={({ pressed }) => [styles.rowHead, pressed ? styles.pressed : null]}
                    >
                      <View style={styles.rowTitleLine}>
                        <NativeBadge
                          label={snapshotReasonLabel(snapshot.reason)}
                          tone={
                            snapshot.reason === 'PUBLISHED'
                              ? 'success'
                              : snapshot.reason === 'BEFORE_RESTORE'
                                ? 'warning'
                                : 'neutral'
                          }
                          size="sm"
                        />
                        <NativeText variant="caption" tone="tertiary" tabularNums>
                          {formatStudioRelative(snapshot.createdAt)}
                        </NativeText>
                      </View>

                      <NativeText variant="footnoteStrong" numberOfLines={expanded ? 3 : 1}>
                        {snapshot.title || t('studio.untitled', 'Sans titre')}
                      </NativeText>

                      <NativeText variant="caption" tone="secondary">
                        {t('studio.snapshot_meta', '{author} · {words} mots · {date}', {
                          author,
                          words: snapshot.wordCount,
                          date: formatStudioDateTime(snapshot.createdAt),
                        })}
                      </NativeText>

                      {previewText ? (
                        <NativeText
                          variant="footnote"
                          tone="secondary"
                          numberOfLines={expanded ? undefined : 2}
                          style={styles.preview}
                        >
                          {previewText}
                          {!expanded && snapshot.content.trim().length > 140 ? '…' : ''}
                        </NativeText>
                      ) : null}
                    </Pressable>

                    <View style={styles.rowActions}>
                      <NativeButton
                        label={
                          expanded
                            ? t('studio.snapshot_collapse', 'Réduire')
                            : t('studio.snapshot_preview', 'Voir le texte')
                        }
                        variant="ghost"
                        size="sm"
                        onPress={() => {
                          playHaptic('Selection');
                          setExpandedId(expanded ? null : snapshot.id);
                        }}
                      />
                      <NativeButton
                        label={t('studio.snapshot_restore_cta', 'Restaurer')}
                        variant="secondary"
                        size="sm"
                        shape="pill"
                        loading={restoringId === snapshot.id}
                        disabled={Boolean(restoringId)}
                        icon={<RotateCcw size={14} color={palette.text} strokeWidth={2} />}
                        onPress={() => confirmRestore(snapshot)}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          )
        ) : eventsQuery.isPending ? (
          <NativeLoadingState label={t('studio.history_loading', 'Chargement…')} />
        ) : eventsQuery.isError ? (
          <NativeErrorState
            message={t('studio.history_events_error', 'Impossible de charger le journal.')}
            onRetry={() => void eventsQuery.refetch()}
            retryLabel={t('common.retry', 'Réessayer')}
          />
        ) : events.length === 0 ? (
          <NativeEmptyState
            icon={<History size={22} color={palette.textTertiary} strokeWidth={1.8} />}
            title={t('studio.history_events_empty_title', 'Aucun événement')}
            message={t(
              'studio.history_events_empty_message',
              'Les publications, programmations et relectures apparaîtront ici.'
            )}
          />
        ) : (
          <View style={[styles.list, { borderColor: palette.border }]}>
            {events.map((event: ArticleEventItem, index: number) => {
              const actor =
                event.actorName ||
                (event.actorUsername ? `@${event.actorUsername}` : null) ||
                t('studio.history_system', 'Système');
              return (
                <View
                  key={event.id}
                  style={[
                    styles.eventRow,
                    index > 0
                      ? {
                          borderTopWidth: StyleSheet.hairlineWidth,
                          borderTopColor: palette.border,
                        }
                      : null,
                  ]}
                >
                  <View style={[styles.eventDot, { backgroundColor: palette.textTertiary }]} />
                  <View style={styles.eventContent}>
                    <View style={styles.eventTopLine}>
                      <NativeText variant="footnoteStrong" numberOfLines={1}>
                        {articleEventLabel(event.type)}
                      </NativeText>
                      <NativeText variant="caption" tone="tertiary" tabularNums>
                        {formatStudioRelative(event.createdAt)}
                      </NativeText>
                    </View>
                    <NativeText variant="caption" tone="secondary">
                      {actor} · {formatStudioDateTime(event.createdAt)}
                    </NativeText>
                    {event.scheduledAt ? (
                      <NativeText variant="caption" tone="secondary">
                        {t('studio.event_scheduled_for', 'Prévu le {date}', {
                          date: formatStudioDateTime(event.scheduledAt),
                        })}
                      </NativeText>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </View>
    </NativeSheet>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: NATIVE_SPACING.md,
  },
  list: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  row: {
    paddingVertical: NATIVE_SPACING.md,
    gap: NATIVE_SPACING.sm,
  },
  rowHead: {
    gap: 5,
  },
  rowTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: NATIVE_SPACING.sm,
  },
  preview: {
    marginTop: 2,
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: NATIVE_SPACING.sm,
  },
  eventRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: NATIVE_SPACING.sm,
    paddingVertical: NATIVE_SPACING.sm + 2,
  },
  eventDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 7,
  },
  eventContent: {
    flex: 1,
    gap: 2,
  },
  eventTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: NATIVE_SPACING.sm,
  },
  pressed: {
    opacity: 0.65,
  },
});
