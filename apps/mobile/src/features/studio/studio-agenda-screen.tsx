// =====================================================================
// 🗓️ StudioAgendaScreen — agenda éditorial (mobile)
// =====================================================================
// GET/POST/DELETE /v1/agenda — articles programmés, pensées programmées,
// idées et échéances. Création/suppression des entrées idée & échéance
// uniquement : la programmation d'un article reste dans son éditeur.
// =====================================================================

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  NativeBadge,
  NativeButton,
  NativeCard,
  NativeEmptyState,
  NativeErrorState,
  NativeInlineMessage,
  NativeLoadingState,
  NativeScreen,
  NativeSegmentedControl,
  NativeText,
  NativeTextField,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';
import { formatDateTime } from '@qoe/formatters';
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

function kindTone(kind: string): 'info' | 'success' | 'warning' | 'neutral' {
  switch (kind) {
    case 'article':
      return 'info';
    case 'thought':
      return 'success';
    case 'deadline':
      return 'warning';
    default:
      return 'neutral';
  }
}

function formatDateValue(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return formatDateTime(date);
}

function StudioShell({ children }: { children: React.ReactNode }) {
  const { palette } = useNativeTheme();
  return (
    <View style={{ flex: 1, backgroundColor: palette.background }}>
      <CustomSubHeader
        title={t('studio.agenda_title', 'Agenda')}
        subtitle={t('studio.agenda_subtitle', 'Programmation et échéances')}
      />
      <NativeScreen
        scroll
        edges={['bottom']}
        padded
        contentContainerStyle={{ paddingTop: 115, paddingBottom: 64, gap: Spacing.md }}
        scrollProps={{ keyboardShouldPersistTaps: 'handled' }}
      >
        {children}
      </NativeScreen>
    </View>
  );
}

function AgendaContent({ publisherId }: { publisherId: string }) {
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<EntryKind>('idea');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [dueDate, setDueDate] = useState('');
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

  const createMutation = useMutation({
    mutationFn: async () => {
      const cleanTitle = title.trim();
      if (!cleanTitle) {
        throw new Error(t('studio.agenda_title_required', 'Le titre est requis.'));
      }
      let dueAt: string | undefined;
      if (kind === 'deadline') {
        if (!dueDate.trim()) {
          throw new Error(t('studio.agenda_due_required', 'Une échéance demande une date.'));
        }
        const parsed = new Date(`${dueDate.trim()}T12:00:00`);
        if (Number.isNaN(parsed.getTime())) {
          throw new Error(t('studio.agenda_due_invalid', 'Date invalide (format AAAA-MM-JJ).'));
        }
        dueAt = parsed.toISOString();
      } else if (dueDate.trim()) {
        const parsed = new Date(`${dueDate.trim()}T12:00:00`);
        if (Number.isNaN(parsed.getTime())) {
          throw new Error(t('studio.agenda_due_invalid', 'Date invalide (format AAAA-MM-JJ).'));
        }
        dueAt = parsed.toISOString();
      }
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
      setTitle('');
      setNotes('');
      setDueDate('');
      setFormError(null);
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

  if (agendaQuery.isPending) {
    return <NativeLoadingState label={t('studio.agenda_loading', 'Chargement de l’agenda…')} />;
  }

  if (agendaQuery.isError || !agendaQuery.data) {
    return (
      <NativeErrorState
        message={
          agendaQuery.error instanceof Error
            ? agendaQuery.error.message
            : t('studio.agenda_error', 'Impossible de charger l’agenda.')
        }
        onRetry={() => void agendaQuery.refetch()}
        retryLabel={t('studio.retry', 'Réessayer')}
      />
    );
  }

  const items = [...(agendaQuery.data.items ?? [])].sort((a, b) => {
    const da = new Date(a.dueAt ?? a.date ?? a.scheduledAt ?? 0).getTime();
    const db = new Date(b.dueAt ?? b.date ?? b.scheduledAt ?? 0).getTime();
    return da - db;
  });
  const prefs = agendaQuery.data.preferences;

  return (
    <>
      <NativeCard variant="outlined" padding="md">
        <NativeText variant="heading" style={styles.sectionTitle}>
          {t('studio.agenda_new_title', 'Nouvelle entrée')}
        </NativeText>
        <NativeSegmentedControl<EntryKind>
          options={[
            { key: 'idea', label: t('studio.agenda_kind_idea', 'Idée') },
            { key: 'deadline', label: t('studio.agenda_kind_deadline', 'Échéance') },
          ]}
          value={kind}
          onChange={setKind}
        />
        <View style={styles.formGap}>
          <NativeTextField
            label={t('studio.agenda_field_title', 'Titre')}
            value={title}
            onChangeText={setTitle}
            placeholder={t('studio.agenda_title_placeholder', 'Titre de l’idée ou de l’échéance')}
            editable={!createMutation.isPending}
          />
          <NativeTextField
            label={t('studio.agenda_field_date', 'Date (AAAA-MM-JJ)')}
            value={dueDate}
            onChangeText={setDueDate}
            placeholder="2027-01-15"
            autoCapitalize="none"
            editable={!createMutation.isPending}
          />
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
      </NativeCard>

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

      {items.length === 0 ? (
        <NativeEmptyState
          title={t('studio.agenda_empty_title', 'Agenda vide')}
          message={t(
            'studio.agenda_empty_message',
            'Ajoutez une idée ou une échéance, ou programmez un article depuis son éditeur.'
          )}
        />
      ) : (
        items.map((item) => (
          <NativeCard key={item.id} padding="md" style={styles.itemCard}>
            <View style={styles.itemHeader}>
              <NativeBadge label={kindLabel(item.kind)} tone={kindTone(item.kind)} />
              {item.status ? (
                <NativeText variant="caption" tone="tertiary">
                  {item.status}
                </NativeText>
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
            <NativeText variant="caption" tone="tertiary">
              {[formatDateValue(item.dueAt ?? item.date ?? item.scheduledAt), item.publisherName]
                .filter(Boolean)
                .join(' · ')}
            </NativeText>
            {item.kind === 'idea' || item.kind === 'deadline' ? (
              <View style={styles.itemActions}>
                <NativeButton
                  label={t('studio.delete', 'Supprimer')}
                  variant="ghost"
                  size="sm"
                  onPress={() => confirmDelete(item)}
                  loading={deleteMutation.isPending && deleteMutation.variables === item.id}
                />
              </View>
            ) : null}
          </NativeCard>
        ))
      )}
    </>
  );
}

export function StudioAgendaScreen() {
  const { palette } = useNativeTheme();
  const { publisherId, isCreator, isLoading, refetch } = useStudioWorkspace();
  const allowed = Boolean(publisherId) && isCreator;

  return (
    <StudioShell>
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
          icon={<NativeText color={palette.textSecondary}>◌</NativeText>}
          title={t('studio.restricted_title', 'Espace auteur')}
          message={t(
            'studio.restricted_message',
            'Le studio est réservé aux comptes créateurs et administrateurs.'
          )}
        />
      ) : null}
      {allowed && publisherId ? <AgendaContent publisherId={publisherId} /> : null}
    </StudioShell>
  );
}

const styles = StyleSheet.create({
  sectionTitle: {
    marginBottom: Spacing.sm,
  },
  formGap: {
    gap: Spacing.sm,
    marginTop: Spacing.sm,
  },
  itemCard: {
    gap: Spacing.xs,
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  itemActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: Spacing.xs,
  },
});
