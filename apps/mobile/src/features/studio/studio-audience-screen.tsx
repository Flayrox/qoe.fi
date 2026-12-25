// =====================================================================
// 👥 StudioAudienceScreen — abonnés & newsletters (mobile)
// =====================================================================
// Lecture seule, avec les endpoints du studio web :
//  - GET /v1/analytics/audience/subscribers?publisherId=
//  - GET /v1/newsletters?publisherId=
//  - GET /v1/newsletters/stats?publisherId=
// La création et l'envoi de campagnes restent sur le studio web (actions
// sensibles : step-up + garde d'autorisation).
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  NativeBadge,
  NativeButton,
  NativeCard,
  NativeEmptyState,
  NativeErrorState,
  NativeInlineMessage,
  NativeListRow,
  NativeListSection,
  NativeListSeparator,
  NativeLoadingState,
  NativeScreen,
  NativeText,
  NativeTextField,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';
import { formatDate, formatDateTime } from '@qoe/formatters';

function formatEuro(cents: number): string {
  const value = Number.isFinite(cents) ? cents / 100 : 0;
  return `${value.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} €`;
}

function formatDay(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return formatDate(date, { day: 'numeric', month: 'short', year: 'numeric' });
}

function StudioShell({ children }: { children: ReactNode }) {
  const { palette } = useNativeTheme();
  return (
    <View style={{ flex: 1, backgroundColor: palette.background }}>
      <CustomSubHeader
        title={t('studio.audience_title', 'Abonnés & newsletters')}
        subtitle={t('studio.audience_subtitle', 'Audience et e-mails')}
      />
      <NativeScreen
        scroll
        edges={['bottom']}
        padded
        contentContainerStyle={{ paddingTop: 115, paddingBottom: 64, gap: Spacing.md }}
      >
        {children}
      </NativeScreen>
    </View>
  );
}

function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  const { palette } = useNativeTheme();
  return (
    <NativeCard padding="md" style={styles.statCard}>
      <NativeText variant="caption" tone="secondary">
        {label}
      </NativeText>
      <NativeText variant="title" color={palette.text}>
        {value}
      </NativeText>
      {hint ? (
        <NativeText variant="caption" tone="tertiary">
          {hint}
        </NativeText>
      ) : null}
    </NativeCard>
  );
}

function AudienceContent({ publisherId }: { publisherId: string }) {
  const queryClient = useQueryClient();
  const [formOpen, setFormOpen] = useState(false);
  const [subject, setSubject] = useState('');
  const [previewText, setPreviewText] = useState('');
  const [html, setHtml] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [digesting, setDigesting] = useState(false);
  const [busyIssue, setBusyIssue] = useState<{ id: string; action: 'send' | 'delete' } | null>(
    null
  );

  const refreshIssues = async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: ['studio', 'audience', 'newsletters', publisherId],
      }),
      queryClient.invalidateQueries({
        queryKey: ['studio', 'audience', 'newsletter-stats', publisherId],
      }),
    ]);
  };

  const createNewsletter = async () => {
    if (creating) return;
    if (!subject.trim()) {
      setFormError(t('studio.newsletter_subject_required', 'Le sujet est requis.'));
      return;
    }
    if (!html.trim()) {
      setFormError(t('studio.newsletter_html_required', 'Le contenu est requis.'));
      return;
    }
    setCreating(true);
    setFormError(null);
    try {
      const res = await apiClient.createNewsletter({
        publisherId,
        subject: subject.trim(),
        previewText: previewText.trim() || undefined,
        html,
      });
      if (!res.ok) throw new Error(res.error);
      await refreshIssues();
      setSubject('');
      setPreviewText('');
      setHtml('');
      setFormOpen(false);
      Toast.show(t('studio.newsletter_created', 'Brouillon de newsletter créé.'), 'success');
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : t('studio.newsletter_create_error', 'Création impossible.')
      );
    } finally {
      setCreating(false);
    }
  };

  const createDigest = async () => {
    if (digesting) return;
    setDigesting(true);
    try {
      const res = await apiClient.createNewsletterDigest({ publisherId, days: 7, limit: 5 });
      if (!res.ok) throw new Error(res.error);
      await refreshIssues();
      Toast.show(t('studio.newsletter_digest_created', 'Résumé généré en brouillon.'), 'success');
    } catch (err) {
      Toast.show(
        err instanceof Error
          ? err.message
          : t('studio.newsletter_digest_error', 'Génération impossible.'),
        'error'
      );
    } finally {
      setDigesting(false);
    }
  };

  const sendIssue = async (issueId: string) => {
    if (busyIssue) return;
    setBusyIssue({ id: issueId, action: 'send' });
    try {
      const res = await apiClient.sendNewsletter(issueId);
      if (!res.ok) throw new Error(res.error);
      await refreshIssues();
      Toast.show(t('studio.newsletter_sent', 'Newsletter mise en file d’envoi.'), 'success');
    } catch (err) {
      Toast.show(
        err instanceof Error ? err.message : t('studio.newsletter_send_error', 'Envoi impossible.'),
        'error'
      );
    } finally {
      setBusyIssue(null);
    }
  };

  const confirmSend = (issueId: string, issueSubject: string) => {
    Alert.alert(
      t('studio.newsletter_send_title', 'Envoyer cette newsletter ?'),
      t('studio.newsletter_send_message', '« {subject} » sera envoyée aux abonnés.', {
        subject: issueSubject,
      }),
      [
        { text: t('studio.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('studio.newsletter_send', 'Envoyer'),
          onPress: () => void sendIssue(issueId),
        },
      ]
    );
  };

  const deleteIssue = async (issueId: string) => {
    if (busyIssue) return;
    setBusyIssue({ id: issueId, action: 'delete' });
    try {
      const res = await apiClient.deleteNewsletter(issueId);
      if (!res.ok) throw new Error(res.error);
      await refreshIssues();
      Toast.show(t('studio.newsletter_deleted', 'Newsletter supprimée.'), 'success');
    } catch (err) {
      Toast.show(
        err instanceof Error
          ? err.message
          : t('studio.newsletter_delete_error', 'Suppression impossible.'),
        'error'
      );
    } finally {
      setBusyIssue(null);
    }
  };

  const confirmDelete = (issueId: string, issueSubject: string) => {
    Alert.alert(
      t('studio.newsletter_delete_title', 'Supprimer ce brouillon ?'),
      t('studio.newsletter_delete_message', '« {subject} » sera supprimée.', {
        subject: issueSubject,
      }),
      [
        { text: t('studio.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('studio.delete', 'Supprimer'),
          style: 'destructive',
          onPress: () => void deleteIssue(issueId),
        },
      ]
    );
  };

  const subscribersQuery = useQuery({
    queryKey: ['studio', 'audience', 'subscribers', publisherId],
    queryFn: async () => {
      const res = await apiClient.getSubscribers(publisherId);
      if (!res.ok) throw new Error(res.error);
      return res.data.subscribers ?? [];
    },
  });

  const newslettersQuery = useQuery({
    queryKey: ['studio', 'audience', 'newsletters', publisherId],
    queryFn: async () => {
      const res = await apiClient.getNewsletterIssues(publisherId);
      if (!res.ok) throw new Error(res.error);
      return res.data.items ?? [];
    },
  });

  const statsQuery = useQuery({
    queryKey: ['studio', 'audience', 'newsletter-stats', publisherId],
    queryFn: async () => {
      const res = await apiClient.getNewsletterStats(publisherId);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  const subscribers = subscribersQuery.data ?? [];
  const activeCount = subscribers.filter((sub) => sub.isActive).length;
  const premiumCount = subscribers.filter((sub) => sub.isActive && sub.isPremium).length;
  const ltvCents = subscribers
    .filter((sub) => sub.isActive)
    .reduce((sum, sub) => sum + (sub.ltvCents ?? 0), 0);

  return (
    <>
      {subscribersQuery.isPending ? (
        <NativeLoadingState label={t('studio.audience_loading', 'Chargement des abonnés…')} />
      ) : subscribersQuery.isError ? (
        <NativeErrorState
          message={
            subscribersQuery.error instanceof Error
              ? subscribersQuery.error.message
              : t('studio.audience_error', 'Impossible de charger les abonnés.')
          }
          onRetry={() => void subscribersQuery.refetch()}
          retryLabel={t('studio.retry', 'Réessayer')}
        />
      ) : (
        <>
          <View style={styles.statGrid}>
            <StatCard
              label={t('studio.audience_stat_total', 'Abonnés')}
              value={String(subscribers.length)}
            />
            <StatCard
              label={t('studio.audience_stat_active', 'Actifs')}
              value={String(activeCount)}
            />
            <StatCard
              label={t('studio.audience_stat_premium', 'Payants actifs')}
              value={String(premiumCount)}
            />
            <StatCard
              label={t('studio.audience_stat_ltv', 'Valeur cumulée (LTV)')}
              value={formatEuro(ltvCents)}
            />
          </View>

          <NativeListSection
            title={t('studio.audience_subscribers_list', 'Liste des abonnés')}
            footnote={
              subscribers.length === 0
                ? t('studio.audience_subscribers_empty', 'Aucun abonné pour le moment.')
                : undefined
            }
          >
            {subscribers.map((sub, index) => (
              <View key={sub.id}>
                <NativeListRow
                  label={sub.email}
                  description={t('studio.audience_since', 'Abonné depuis le {date}', {
                    date: formatDay(sub.createdAt),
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
                {index < subscribers.length - 1 ? <NativeListSeparator /> : null}
              </View>
            ))}
          </NativeListSection>
        </>
      )}

      <View style={styles.actionsRow}>
        <NativeButton
          label={t('studio.newsletter_new', 'Nouvelle newsletter')}
          size="sm"
          onPress={() => {
            setFormError(null);
            setFormOpen((open) => !open);
          }}
        />
        <NativeButton
          label={t('studio.newsletter_digest', 'Générer un résumé')}
          variant="outline"
          size="sm"
          onPress={() => void createDigest()}
          loading={digesting}
          disabled={Boolean(busyIssue)}
        />
      </View>

      {formOpen ? (
        <NativeCard variant="outlined" padding="md" style={styles.card}>
          <NativeText variant="heading">
            {t('studio.newsletter_new_title', 'Nouveau brouillon')}
          </NativeText>
          {formError ? <NativeInlineMessage message={formError} tone="danger" /> : null}
          <NativeTextField
            label={t('studio.newsletter_subject', 'Sujet')}
            value={subject}
            onChangeText={setSubject}
            placeholder={t('studio.newsletter_subject_placeholder', 'Objet de l’e-mail')}
            maxLength={200}
            editable={!creating}
          />
          <NativeTextField
            label={t('studio.newsletter_preview', 'Texte d’aperçu (optionnel)')}
            value={previewText}
            onChangeText={setPreviewText}
            placeholder={t('studio.newsletter_preview_placeholder', 'Aperçu dans la boîte mail')}
            maxLength={200}
            editable={!creating}
          />
          <NativeTextField
            label={t('studio.newsletter_html', 'Contenu (HTML ou texte)')}
            value={html}
            onChangeText={setHtml}
            placeholder={t('studio.newsletter_html_placeholder', 'Contenu de la newsletter…')}
            multiline
            editable={!creating}
            inputStyle={styles.htmlInput}
          />
          <View style={styles.actionsRow}>
            <NativeButton
              label={t('studio.newsletter_save', 'Enregistrer le brouillon')}
              size="sm"
              onPress={() => void createNewsletter()}
              loading={creating}
            />
            <NativeButton
              label={t('studio.cancel', 'Annuler')}
              variant="ghost"
              size="sm"
              disabled={creating}
              onPress={() => {
                setFormOpen(false);
                setFormError(null);
              }}
            />
          </View>
        </NativeCard>
      ) : null}

      <NativeListSection
        title={t('studio.newsletters_title', 'Newsletters')}
        footnote={
          !newslettersQuery.isPending &&
          !newslettersQuery.isError &&
          (newslettersQuery.data ?? []).length === 0
            ? t('studio.newsletters_empty', 'Aucun numéro de newsletter.')
            : undefined
        }
      >
        {newslettersQuery.isPending ? (
          <View style={{ paddingVertical: Spacing.md }}>
            <NativeLoadingState
              label={t('studio.newsletters_loading', 'Chargement des newsletters…')}
            />
          </View>
        ) : newslettersQuery.isError ? (
          <NativeErrorState
            message={
              newslettersQuery.error instanceof Error
                ? newslettersQuery.error.message
                : t('studio.newsletters_error', 'Impossible de charger les newsletters.')
            }
            onRetry={() => void newslettersQuery.refetch()}
            retryLabel={t('studio.retry', 'Réessayer')}
          />
        ) : (
          (newslettersQuery.data ?? []).map((issue, index, list) => (
            <View key={issue.id}>
              <NativeListRow
                label={issue.subject}
                description={[
                  formatDateTime(issue.sentAt ?? issue.createdAt),
                  t('studio.newsletter_recipients', '{sent}/{total} envoyés', {
                    sent: String(issue.sentCount ?? 0),
                    total: String(issue.totalRecipients ?? 0),
                  }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
                right={<NativeBadge label={issue.status} tone="outline" />}
                accessibilityLabel={issue.subject}
              />
              <View style={styles.issueActions}>
                {issue.status === 'DRAFT' || issue.status === 'FAILED' ? (
                  <NativeButton
                    label={t('studio.newsletter_send', 'Envoyer')}
                    size="sm"
                    variant="outline"
                    onPress={() => confirmSend(issue.id, issue.subject)}
                    loading={busyIssue?.id === issue.id && busyIssue.action === 'send'}
                    disabled={Boolean(busyIssue)}
                  />
                ) : null}
                {issue.status === 'DRAFT' || issue.status === 'FAILED' ? (
                  <NativeButton
                    label={t('studio.delete', 'Supprimer')}
                    size="sm"
                    variant="ghost"
                    onPress={() => confirmDelete(issue.id, issue.subject)}
                    loading={busyIssue?.id === issue.id && busyIssue.action === 'delete'}
                    disabled={Boolean(busyIssue)}
                  />
                ) : null}
              </View>
              {index < list.length - 1 ? <NativeListSeparator /> : null}
            </View>
          ))
        )}
      </NativeListSection>

      <NativeCard variant="outlined" padding="md">
        <NativeText variant="heading" style={styles.cardTitle}>
          {t('studio.newsletters_stats_title', 'Clics dans les e-mails')}
        </NativeText>
        {statsQuery.isPending ? (
          <NativeLoadingState
            inline
            label={t('studio.newsletters_stats_loading', 'Chargement des statistiques…')}
          />
        ) : statsQuery.isError ? (
          <NativeInlineMessage
            tone="info"
            message={
              statsQuery.error instanceof Error
                ? statsQuery.error.message
                : t(
                    'studio.newsletters_stats_error',
                    'Statistiques de clics indisponibles pour le moment.'
                  )
            }
          />
        ) : (
          <>
            <View style={styles.statsRow}>
              <StatCard
                label={t('studio.newsletters_clicks', 'Clics')}
                value={String(statsQuery.data?.clicks ?? 0)}
              />
              <StatCard
                label={t('studio.newsletters_unique', 'Destinataires uniques')}
                value={String(statsQuery.data?.uniqueRecipients ?? 0)}
              />
            </View>
            {(statsQuery.data?.links ?? []).length > 0 ? (
              <View style={styles.statsList}>
                <NativeText variant="caption" tone="secondary">
                  {t('studio.newsletters_top_links', 'Liens les plus cliqués')}
                </NativeText>
                {(statsQuery.data?.links ?? []).slice(0, 5).map((link) => (
                  <View key={link.url} style={styles.linkRow}>
                    <NativeText variant="footnote" numberOfLines={1} style={styles.linkUrl}>
                      {link.url}
                    </NativeText>
                    <NativeText variant="caption" tone="secondary">
                      {String(link.clicks)}
                    </NativeText>
                  </View>
                ))}
              </View>
            ) : null}
            {(statsQuery.data?.messages ?? []).length > 0 ? (
              <View style={styles.statsList}>
                <NativeText variant="caption" tone="secondary">
                  {t('studio.newsletters_top_messages', 'Messages les plus cliqués')}
                </NativeText>
                {(statsQuery.data?.messages ?? []).slice(0, 5).map((message) => (
                  <View key={`${message.messageType}-${message.messageId}`} style={styles.linkRow}>
                    <NativeText variant="footnote" numberOfLines={1} style={styles.linkUrl}>
                      {message.title || message.messageId}
                    </NativeText>
                    <NativeText variant="caption" tone="secondary">
                      {String(message.clicks)}
                    </NativeText>
                  </View>
                ))}
              </View>
            ) : null}
          </>
        )}
      </NativeCard>

      <NativeInlineMessage
        message={t(
          'studio.audience_footnote',
          'Création, envoi et suppression des newsletters passent par les mêmes routes que le studio web.'
        )}
      />
    </>
  );
}

export function StudioAudienceScreen() {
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
      {allowed && publisherId ? <AudienceContent publisherId={publisherId} /> : null}
    </StudioShell>
  );
}

const styles = StyleSheet.create({
  statGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  statCard: {
    flexBasis: '47%',
    flexGrow: 1,
    gap: Spacing.xs,
  },
  badges: {
    flexDirection: 'row',
    gap: Spacing.xs,
    alignItems: 'center',
  },
  cardTitle: {
    marginBottom: Spacing.sm,
  },
  statsRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  statsList: {
    gap: Spacing.xs,
    marginTop: Spacing.md,
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  linkUrl: {
    flex: 1,
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  card: {
    gap: Spacing.sm,
  },
  htmlInput: {
    minHeight: 140,
    textAlignVertical: 'top',
  },
  issueActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.sm,
    paddingBottom: Spacing.sm,
  },
});
