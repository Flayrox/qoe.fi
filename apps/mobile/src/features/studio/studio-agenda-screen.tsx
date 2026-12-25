// =====================================================================
// 🗓️ StudioAgendaScreen — agenda éditorial v2 (timeline + sheet ajout)
// =====================================================================
// GET/POST/DELETE /v1/agenda — articles programmés, pensées programmées,
// idées et échéances. La timeline est visible dès l'ouverture ; le
// formulaire de création vit dans une `NativeSheet` déclenchée par `+`,
// avec `NativeDateTimePicker` natif (zéro saisie AAAA-MM-JJ manuelle).
// =====================================================================

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { CalendarDays, Ellipsis, Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatStudioDateTime, getActiveLocale } from './studio-format';
import { StudioScreenShell } from './studio-shell';
import { LiquidElasticButton } from '@/components/liquid-tab-bar/LiquidElasticButton';
import {
  NATIVE_RADII,
  NativeBadge,
  NativeButton,
  NativeDateTimePicker,
  NativeDropdownMenu,
  NativeEmptyState,
  NativeErrorState,
  NativeFilterChip,
  NativeInlineMessage,
  NativeLoadingState,
  NativeSheet,
  NativeText,
  NativeTextField,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import type { StudioAgendaItem } from '@qoe/sdk/mobile';

type EntryKind = 'idea' | 'deadline';

function kindLabel(kind: string): string {
  switch (kind) {
    case 'article':
      return t('studio.agenda_kind_article', 'Article');
    case 'thought':
      return t('studio.agenda_kind_thought', 'Pensée');
    case 'deadline':
      return t('studio.agenda_kind_deadline', 'Échéance');
    default:
      return t('studio.agenda_kind_idea', 'Idée');
  }
}

function kindTone(kind: string): 'brand' | 'success' | 'warning' | 'neutral' {
  switch (kind) {
    case 'article':
      return 'brand';
    case 'thought':
      return 'success';
    case 'deadline':
      return 'warning';
    default:
      return 'neutral';
  }
}

function defaultTomorrow(): Date {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  date.setHours(9, 0, 0, 0);
  return date;
}

function AgendaContent({
  publisherId,
  createOpen,
  onCloseCreate,
  onOpenCreate,
}: {
  publisherId: string;
  createOpen: boolean;
  onCloseCreate: () => void;
  onOpenCreate: () => void;
}) {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();

  const [kind, setKind] = useState<EntryKind>('idea');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [hasDueDate, setHasDueDate] = useState(false);
  const [dueDate, setDueDate] = useState<Date>(() => defaultTomorrow());
  const [formError, setFormError] = useState<string | null>(null);

  const agendaQuery = useQuery({
    queryKey: ['studio', 'agenda', publisherId],
    queryFn: async () => {
      const res = await apiClient.getAgenda(publisherId);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  const invalidate = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['studio', 'agenda', publisherId] }),
      queryClient.invalidateQueries({ queryKey: ['studio', 'dashboard', publisherId] }),
    ]);

  const resetForm = () => {
    setKind('idea');
    setTitle('');
    setNotes('');
    setHasDueDate(false);
    setDueDate(defaultTomorrow());
    setFormError(null);
  };

  const createMutation = useMutation({
    mutationFn: async () => {
      const cleanTitle = title.trim();
      if (!cleanTitle) {
        throw new Error(t('studio.agenda_title_required', 'Le titre est requis.'));
      }
      const dueAt = kind === 'deadline' || hasDueDate ? dueDate.toISOString() : undefined;
      const res = await apiClient.createAgendaEntry({
        publisherId,
        kind,
        title: cleanTitle,
        notes: notes.trim() || undefined,
        dueAt,
      });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    onSuccess: async () => {
      playHaptic('Success');
      resetForm();
      onCloseCreate();
      Toast.show(t('studio.agenda_created', 'Entrée ajoutée à l’agenda.'), 'success');
      await invalidate();
    },
    onError: (err) => {
      setFormError(
        err instanceof Error ? err.message : t('studio.agenda_create_error', 'Création impossible.')
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (entryId: string) => {
      const res = await apiClient.deleteAgendaEntry(entryId);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    onSuccess: async () => {
      playHaptic('Success');
      Toast.show(t('studio.agenda_deleted', 'Entrée supprimée.'), 'success');
      await invalidate();
    },
    onError: (err) => {
      Toast.show(
        err instanceof Error
          ? err.message
          : t('studio.agenda_delete_error', 'Suppression impossible.'),
        'error'
      );
    },
  });

  const confirmDelete = (item: StudioAgendaItem) => {
    Alert.alert(t('studio.agenda_delete_title', 'Supprimer cette entrée ?'), item.title, [
      { text: t('studio.cancel', 'Annuler'), style: 'cancel' },
      {
        text: t('studio.delete', 'Supprimer'),
        style: 'destructive',
        onPress: () => deleteMutation.mutate(item.id),
      },
    ]);
  };

  const items = [...(agendaQuery.data?.items ?? [])].sort((a, b) => {
    const da = new Date(a.dueAt ?? a.date ?? a.scheduledAt ?? 0).getTime();
    const db = new Date(b.dueAt ?? b.date ?? b.scheduledAt ?? 0).getTime();
    return da - db;
  });
  const prefs = agendaQuery.data?.preferences;

  return (
    <>
      {agendaQuery.isPending ? (
        <NativeLoadingState label={t('studio.agenda_loading', 'Chargement de l’agenda…')} />
      ) : agendaQuery.isError || !agendaQuery.data ? (
        <NativeErrorState
          message={
            agendaQuery.error instanceof Error
              ? agendaQuery.error.message
              : t('studio.agenda_error', 'Impossible de charger l’agenda.')
          }
          onRetry={() => void agendaQuery.refetch()}
          retryLabel={t('studio.retry', 'Réessayer')}
        />
      ) : items.length === 0 ? (
        <NativeEmptyState
          title={t('studio.agenda_empty_title', 'Agenda vide')}
          message={t(
            'studio.agenda_empty_message',
            'Ajoutez une idée ou une échéance, ou programmez un article depuis son éditeur.'
          )}
          action={{
            label: t('studio.agenda_add_short', 'Ajouter'),
            onPress: onOpenCreate,
          }}
        />
      ) : (
        <View style={styles.timeline}>
          {items.map((item) => {
            const rawDate = item.dueAt ?? item.date ?? item.scheduledAt;
            const deletable = item.kind === 'idea' || item.kind === 'deadline';
            return (
              <View
                key={item.id}
                style={[
                  styles.itemCard,
                  {
                    backgroundColor: palette.creatorSurface,
                    borderColor: palette.creatorBorder,
                  },
                ]}
              >
                <View style={styles.itemHeader}>
                  <View style={styles.itemBadges}>
                    <NativeBadge label={kindLabel(item.kind)} tone={kindTone(item.kind)} />
                    {item.status ? (
                      <NativeText variant="micro" tone="tertiary">
                        {item.status}
                      </NativeText>
                    ) : null}
                  </View>

                  {deletable ? (
                    <NativeDropdownMenu
                      title={item.title}
                      actions={[
                        {
                          id: 'delete',
                          title: t('studio.delete', 'Supprimer'),
                          icon: Trash2,
                          sfSymbol: 'trash',
                          destructive: true,
                        },
                      ]}
                      onSelect={(actionId) => {
                        if (actionId === 'delete') confirmDelete(item);
                      }}
                    >
                      <View
                        style={[styles.moreButton, { backgroundColor: palette.surfaceElevated }]}
                        accessibilityRole="button"
                        accessibilityLabel={t('studio.agenda_more_actions', 'Actions de l’entrée')}
                      >
                        <Ellipsis size={16} color={palette.textSecondary} strokeWidth={2} />
                      </View>
                    </NativeDropdownMenu>
                  ) : null}
                </View>

                <NativeText variant="callout">{item.title}</NativeText>
                {item.excerpt ? (
                  <NativeText variant="footnote" tone="secondary" numberOfLines={2}>
                    {item.excerpt}
                  </NativeText>
                ) : null}
                {item.notes ? (
                  <NativeText variant="footnote" tone="secondary">
                    {item.notes}
                  </NativeText>
                ) : null}
                {rawDate || item.publisherName ? (
                  <View style={styles.dateRow}>
                    <CalendarDays size={13} color={palette.textTertiary} strokeWidth={2} />
                    <NativeText variant="caption" tone="tertiary" tabularNums>
                      {[formatStudioDateTime(rawDate), item.publisherName]
                        .filter(Boolean)
                        .join(' · ')}
                    </NativeText>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      )}

      <NativeButton
        label={t('studio.agenda_schedule_article', 'Programmer un article')}
        variant="outline"
        onPress={() => router.push('/studio/articles' as Href)}
        fullWidth
      />

      {prefs?.timezone ? (
        <NativeInlineMessage
          message={t(
            'studio.agenda_prefs',
            'Fuseau horaire : {timezone} · Début de semaine : {day}',
            {
              timezone: prefs.timezone,
              day: String(prefs.weekStart),
            }
          )}
        />
      ) : null}

      <NativeSheet
        visible={createOpen}
        onClose={() => {
          if (!createMutation.isPending) onCloseCreate();
        }}
        title={t('studio.agenda_new_title', 'Nouvelle entrée')}
        bottomInset={insets.bottom}
        cancelLabel={t('common.cancel', 'Annuler')}
        closeAccessibilityLabel={t('common.close', 'Fermer')}
      >
        <View style={styles.sheetForm}>
          <View style={styles.chipRow}>
            <NativeFilterChip
              label={t('studio.agenda_kind_idea', 'Idée')}
              selected={kind === 'idea'}
              tone="monochrome"
              onPress={() => {
                playHaptic('Selection');
                setKind('idea');
              }}
            />
            <NativeFilterChip
              label={t('studio.agenda_kind_deadline', 'Échéance')}
              selected={kind === 'deadline'}
              tone="monochrome"
              onPress={() => {
                playHaptic('Selection');
                setKind('deadline');
                setHasDueDate(true);
              }}
            />
          </View>

          <NativeTextField
            label={t('studio.agenda_field_title', 'Titre')}
            value={title}
            onChangeText={(value) => {
              setTitle(value);
              setFormError(null);
            }}
            placeholder={t('studio.agenda_title_placeholder', 'Titre de l’idée ou de l’échéance')}
            editable={!createMutation.isPending}
          />

          {kind === 'idea' ? (
            <NativeFilterChip
              label={
                hasDueDate
                  ? t('studio.agenda_date_attached', 'Date ajoutée')
                  : t('studio.agenda_date_add', 'Ajouter une date')
              }
              selected={hasDueDate}
              tone="brand"
              icon={
                <CalendarDays
                  size={14}
                  color={hasDueDate ? palette.primary : palette.textSecondary}
                  strokeWidth={2}
                />
              }
              onPress={() => setHasDueDate((prev) => !prev)}
            />
          ) : null}

          {kind === 'deadline' || hasDueDate ? (
            <NativeDateTimePicker
              label={t('studio.agenda_field_date_native', 'Date prévue')}
              value={dueDate}
              mode="date"
              locale={getActiveLocale()}
              disabled={createMutation.isPending}
              onChange={setDueDate}
            />
          ) : null}

          <NativeTextField
            label={t('studio.agenda_field_notes', 'Notes (optionnel)')}
            value={notes}
            onChangeText={setNotes}
            placeholder={t('studio.agenda_notes_placeholder', 'Contexte, sources, angles…')}
            multiline
            editable={!createMutation.isPending}
          />

          {formError ? <NativeInlineMessage message={formError} tone="danger" /> : null}

          <NativeButton
            label={t('studio.agenda_add', 'Ajouter à l’agenda')}
            onPress={() => createMutation.mutate()}
            loading={createMutation.isPending}
            fullWidth
          />
        </View>
      </NativeSheet>
    </>
  );
}

export function StudioAgendaScreen() {
  const { palette } = useNativeTheme();
  const { publisherId, isCreator, isLoading, refetch } = useStudioWorkspace();
  const [createOpen, setCreateOpen] = useState(false);
  const allowed = Boolean(publisherId) && isCreator;

  return (
    <StudioScreenShell
      title={t('studio.agenda_title', 'Agenda')}
      subtitle={t('studio.agenda_subtitle', 'Programmation & idées')}
      headerRight={
        allowed ? (
          <LiquidElasticButton
            size={42}
            borderRadius={21}
            accessibilityLabel={t('studio.agenda_add_short', 'Ajouter')}
            onPress={() => {
              playHaptic('Light');
              setCreateOpen(true);
            }}
            icon={<Plus size={20} color={palette.primary} strokeWidth={2.3} />}
          />
        ) : undefined
      }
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
      {allowed && publisherId ? (
        <AgendaContent
          publisherId={publisherId}
          createOpen={createOpen}
          onCloseCreate={() => setCreateOpen(false)}
          onOpenCreate={() => setCreateOpen(true)}
        />
      ) : null}
    </StudioScreenShell>
  );
}

const styles = StyleSheet.create({
  timeline: {
    gap: Spacing.sm,
  },
  itemCard: {
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    gap: 6,
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  itemBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  moreButton: {
    width: 30,
    height: 26,
    borderRadius: NATIVE_RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  sheetForm: {
    gap: Spacing.sm,
    paddingTop: 4,
  },
  chipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
