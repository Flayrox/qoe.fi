import { useInfiniteQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';

import {
  NATIVE_RADII,
  NativeAvatar,
  NativeBadge,
  NativeButton,
  NativeCard,
  NativeEmptyState,
  NativeErrorState,
  NativeFilterChip,
  NativeInlineMessage,
  NativeListSeparator,
  NativeLoadingState,
  NativeRoleBadge,
  NativeSearchPill,
  NativeSheet,
  NativeText,
  NativeTextField,
  NativeToggleRow,
  NativeUserHandle,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

import { describeAuditEntry, formatMediaDateTime } from './media-admin-helpers';
import { styles } from './media-admin-styles';

const AUDIT_CATEGORIES = [
  { id: 'all', label: t('studio.audit_category_all', 'Tout') },
  { id: 'articles', label: t('studio.audit_category_articles', 'Articles') },
  { id: 'team', label: t('studio.audit_category_team', 'Équipe') },
  { id: 'settings', label: t('studio.audit_category_settings', 'Réglages') },
  { id: 'invitations', label: t('studio.audit_category_invitations', 'Invitations') },
  { id: 'api', label: t('studio.audit_category_api', 'Clés API') },
] as const;

export function ActivityTab({ mediaId, canViewAudit }: { mediaId: string; canViewAudit: boolean }) {
  const [category, setCategory] = useState<string>('all');
  const [queryText, setQueryText] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(queryText.trim()), 350);
    return () => clearTimeout(timer);
  }, [queryText]);

  const auditQuery = useInfiniteQuery({
    queryKey: ['studio', 'media-admin', 'audit', mediaId, category, debouncedQuery],
    enabled: canViewAudit,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const res = await apiClient.getMediaAuditLog(mediaId, {
        limit: 30,
        offset: pageParam,
        category: category === 'all' ? undefined : category,
        q: debouncedQuery || undefined,
      });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    getNextPageParam: (lastPage) => {
      const loaded = lastPage.offset + lastPage.entries.length;
      return lastPage.entries.length > 0 && loaded < lastPage.total ? loaded : undefined;
    },
  });

  if (!canViewAudit) {
    return (
      <NativeCard variant="outlined" padding="md" style={styles.card}>
        <NativeEmptyState
          compact
          title={t('studio.media_audit_restricted_title', 'Accès réservé')}
          message={t(
            'studio.media_audit_restricted_message',
            'Le journal d’activité est réservé aux rôles qui administrent le média ou éditent ses contenus.'
          )}
        />
      </NativeCard>
    );
  }

  const entries = auditQuery.data?.pages.flatMap((page) => page.entries) ?? [];
  const lastPage = auditQuery.data?.pages[auditQuery.data.pages.length - 1];
  const total = lastPage?.total ?? entries.length;
  const hasFilters = category !== 'all' || debouncedQuery.length > 0;

  return (
    <>
      <NativeCard variant="outlined" padding="md" style={styles.card}>
        <NativeText variant="heading">
          {t('studio.media_audit_title', 'Journal d’activité')}
        </NativeText>
        <NativeSearchPill
          value={queryText}
          onChangeText={setQueryText}
          placeholder={t('studio.media_audit_search', 'Rechercher une action, un acteur…')}
          accessibilityLabel={t('studio.media_audit_search', 'Rechercher une action, un acteur…')}
          clearAccessibilityLabel={t('studio.media_audit_search_clear', 'Effacer la recherche')}
          cancelLabel={t('common.cancel', 'Annuler')}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.rowChips}>
            {AUDIT_CATEGORIES.map((item) => (
              <NativeFilterChip
                key={item.id}
                label={item.label}
                selected={category === item.id}
                tone="monochrome"
                onPress={() => {
                  playHaptic('Selection');
                  setCategory(item.id);
                }}
              />
            ))}
          </View>
        </ScrollView>
      </NativeCard>

      {auditQuery.isPending ? (
        <NativeLoadingState label={t('studio.media_audit_loading', 'Chargement du journal…')} />
      ) : auditQuery.isError ? (
        <NativeErrorState
          message={
            auditQuery.error instanceof Error
              ? auditQuery.error.message
              : t('studio.media_audit_error', 'Impossible de charger le journal d’activité.')
          }
          onRetry={() => void auditQuery.refetch()}
          retryLabel={t('studio.retry', 'Réessayer')}
        />
      ) : entries.length === 0 ? (
        <NativeEmptyState
          title={
            hasFilters
              ? t('studio.media_audit_empty_filtered_title', 'Aucun résultat')
              : t('studio.media_audit_empty_title', 'Aucune activité')
          }
          message={
            hasFilters
              ? t(
                  'studio.media_audit_empty_filtered',
                  'Aucune activité ne correspond à ces filtres.'
                )
              : t('studio.media_audit_empty', 'Aucune activité enregistrée pour ce média.')
          }
        />
      ) : (
        <NativeCard variant="outlined" padding="none" style={styles.listCard}>
          {entries.map((entry, index) => {
            const actorName =
              entry.actor?.name ||
              entry.actor?.username ||
              t('studio.media_audit_deleted_member', 'Membre supprimé');
            const description = describeAuditEntry(entry);
            return (
              <View key={entry.id}>
                {index > 0 ? <NativeListSeparator /> : null}
                <View style={styles.auditRow}>
                  <NativeText variant="footnote">
                    <NativeText variant="footnoteStrong">{actorName}</NativeText>{' '}
                    {description.summary}
                  </NativeText>
                  {description.detail ? (
                    <NativeText variant="caption" tone="secondary">
                      {description.detail}
                    </NativeText>
                  ) : null}
                  <NativeText variant="caption" tone="tertiary">
                    {formatMediaDateTime(entry.createdAt)}
                  </NativeText>
                </View>
              </View>
            );
          })}
          <NativeListSeparator />
          <View style={styles.auditFooter}>
            <NativeText variant="caption" tone="secondary">
              {t('studio.media_audit_count', '{shown} / {total} entrées', {
                shown: String(entries.length),
                total: String(total),
              })}
            </NativeText>
            {auditQuery.hasNextPage ? (
              <NativeButton
                label={t('studio.media_audit_load_more', 'Charger plus')}
                size="sm"
                variant="ghost"
                loading={auditQuery.isFetchingNextPage}
                disabled={auditQuery.isFetchingNextPage}
                onPress={() => void auditQuery.fetchNextPage()}
              />
            ) : null}
          </View>
        </NativeCard>
      )}
    </>
  );
}

// ─── Écran principal ─────────────────────────────────────────────────
