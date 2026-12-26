// =====================================================================
// ✉️ StudioNewslettersScreen — numéros, digest, programmation & clics
// =====================================================================
// Scindé de `studio-audience-screen.tsx` :
//  - GET /v1/newsletters?publisherId=
//  - GET /v1/newsletters/stats?publisherId=
//  - POST/PATCH/DELETE /v1/newsletters…
//  - POST/DELETE /v1/newsletters/{id}/schedule (via `NativeDateTimePicker`,
//    zéro saisie AAAA-MM-JJ manuelle !)
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import {
  CalendarClock,
  Ellipsis,
  PenLine,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatStudioCount, formatStudioDateTime, getActiveLocale } from './studio-format';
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
  NativeInlineMessage,
  NativeListRow,
  NativeListSection,
  NativeListSeparator,
  NativeLoadingState,
  NativeSheet,
  NativeText,
  NativeTextField,
  Toast,
  useNativeTheme,
  type NativeMenuAction,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

function resolveInitialScheduleDate(scheduledAt?: string | null): Date {
  const existing = scheduledAt ? new Date(scheduledAt) : null;
  if (existing && !Number.isNaN(existing.getTime()) && existing.getTime() > Date.now()) {
    return existing;
  }
  return defaultScheduleDate();
}

function defaultScheduleDate(): Date {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  date.setHours(9, 0, 0, 0);
  return date;
}

/** Corps par défaut d'une newsletter qui annonce un article. */
function buildArticleHtml(article: { title: string; url: string }): string {
  const link = article.url.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  const title = article.title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<h2><a href="${link}">${title}</a></h2>\n<p><a href="${link}">Lire l'article</a></p>`;
}

function issueStatusTone(status: string): 'success' | 'warning' | 'danger' | 'neutral' {
  switch (status) {
    case 'SENT':
      return 'success';
    case 'SENDING':
    case 'SCHEDULED':
      return 'warning';
    case 'FAILED':
      return 'danger';
    default:
      return 'neutral';
  }
}

function NewslettersContent({
  publisherId,
  composeOpen,
  setComposeOpen,
}: {
  publisherId: string;
  composeOpen: boolean;
  setComposeOpen: (open: boolean) => void;
}) {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [subject, setSubject] = useState('');
  const [previewText, setPreviewText] = useState('');
  const [html, setHtml] = useState('');
  // Article annoncé (optionnel) : absent = message libre (Pro) ou digest.
  // Le digest garde articleId null et reste modifiable sans forfait Pro.
  const [articleId, setArticleId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [digesting, setDigesting] = useState(false);
  const [busyIssue, setBusyIssue] = useState<{
    id: string;
    action: 'send' | 'delete' | 'cancel-schedule';
  } | null>(null);

  const [scheduleTarget, setScheduleTarget] = useState<{
    id: string;
    subject: string;
    hasExisting: boolean;
  } | null>(null);
  const [scheduleDate, setScheduleDate] = useState<Date>(() => defaultScheduleDate());
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [scheduling, setScheduling] = useState(false);

  const newslettersQuery = useQuery({
    queryKey: ['studio', 'audience', 'newsletters', publisherId],
    queryFn: async () => {
      const res = await apiClient.getNewsletterIssues(publisherId);
      if (!res.ok) throw new Error(res.error);
      return res.data.items ?? [];
    },
  });

  const articlesQuery = useQuery({
    queryKey: ['studio', 'audience', 'newsletter-articles', publisherId],
    queryFn: async () => {
      const res = await apiClient.getNewsletterArticles(publisherId);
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

  const resetForm = () => {
    setSubject('');
    setPreviewText('');
    setHtml('');
    setArticleId(null);
    setEditingId(null);
    setFormError(null);
    setComposeOpen(false);
  };

  const selectArticle = (nextArticleId: string) => {
    if (!nextArticleId) {
      setArticleId(null);
      return;
    }
    const article = (articlesQuery.data ?? []).find((item) => item.id === nextArticleId);
    setArticleId(nextArticleId);
    if (article) {
      if (!subject.trim()) setSubject(article.title);
      if (!html.trim()) setHtml(buildArticleHtml(article));
    }
  };

  const saveNewsletter = async () => {
    if (saving) return;
    if (!subject.trim()) {
      setFormError(t('studio.newsletter_subject_required', 'Le sujet est requis.'));
      return;
    }
    if (!html.trim()) {
      setFormError(t('studio.newsletter_html_required', 'Le contenu est requis.'));
      return;
    }
    const wasEditing = Boolean(editingId);
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        publisherId,
        subject: subject.trim(),
        previewText: previewText.trim(),
        html,
        articleId,
      };
      const res = editingId
        ? await apiClient.updateNewsletter(editingId, payload)
        : await apiClient.createNewsletter(payload);
      if (!res.ok) throw new Error(res.error);
      playHaptic('Success');
      await refreshIssues();
      resetForm();
      Toast.show(
        wasEditing
          ? t('studio.newsletter_updated', 'Brouillon mis à jour.')
          : t('studio.newsletter_created', 'Brouillon de newsletter créé.'),
        'success'
      );
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : wasEditing
            ? t('studio.newsletter_update_error', 'Mise à jour impossible.')
            : t('studio.newsletter_create_error', 'Création impossible.')
      );
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (issue: {
    id: string;
    subject: string;
    previewText: string | null;
    html?: string;
    articleId?: string | null;
  }) => {
    setEditingId(issue.id);
    setSubject(issue.subject ?? '');
    setPreviewText(issue.previewText ?? '');
    setHtml(issue.html ?? '');
    setArticleId(issue.articleId ?? null);
    setFormError(null);
    setComposeOpen(true);
  };

  const openSchedule = (issue: { id: string; subject: string; scheduledAt?: string | null }) => {
    setScheduleDate(resolveInitialScheduleDate(issue.scheduledAt));
    setScheduleError(null);
    setScheduleTarget({
      id: issue.id,
      subject: issue.subject,
      hasExisting: Boolean(issue.scheduledAt),
    });
  };

  const submitSchedule = async () => {
    if (!scheduleTarget || scheduling) return;
    if (scheduleDate.getTime() <= Date.now()) {
      setScheduleError(t('studio.newsletter_schedule_future', 'La date doit être dans le futur.'));
      return;
    }
    setScheduling(true);
    setScheduleError(null);
    try {
      const res = await apiClient.scheduleNewsletter(scheduleTarget.id, scheduleDate.toISOString());
      if (!res.ok) throw new Error(res.error);
      playHaptic('Success');
      await refreshIssues();
      setScheduleTarget(null);
      Toast.show(t('studio.newsletter_scheduled', 'Envoi programmé.'), 'success');
    } catch (err) {
      setScheduleError(
        err instanceof Error
          ? err.message
          : t('studio.newsletter_schedule_error', 'Programmation impossible.')
      );
    } finally {
      setScheduling(false);
    }
  };

  const cancelSchedule = async (issueId: string) => {
    if (busyIssue) return;
    setBusyIssue({ id: issueId, action: 'cancel-schedule' });
    try {
      const res = await apiClient.cancelNewsletterSchedule(issueId);
      if (!res.ok) throw new Error(res.error);
      playHaptic('Success');
      await refreshIssues();
      setScheduleTarget(null);
      Toast.show(t('studio.newsletter_schedule_cancelled', 'Programmation annulée.'), 'success');
    } catch (err) {
      Toast.show(
        err instanceof Error
          ? err.message
          : t('studio.newsletter_schedule_cancel_error', 'Annulation impossible.'),
        'error'
      );
    } finally {
      setBusyIssue(null);
    }
  };

  const createDigest = async () => {
    if (digesting) return;
    setDigesting(true);
    try {
      const res = await apiClient.createNewsletterDigest({ publisherId, days: 7, limit: 5 });
      if (!res.ok) throw new Error(res.error);
      playHaptic('Success');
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
      playHaptic('Success');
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
      playHaptic('Success');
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

  const issues = newslettersQuery.data ?? [];

  return (
    <>
      {/* Synthèse clics e-mails (`creatorSurface` / `creatorBorder`) */}
      <View
        style={[
          styles.statsCard,
          { backgroundColor: palette.creatorSurface, borderColor: palette.creatorBorder },
        ]}
      >
        <View style={styles.statsHeader}>
          <NativeText variant="overline" tone="secondary">
            {t('studio.newsletters_stats_title', 'Clics dans les e-mails').toLocaleUpperCase()}
          </NativeText>
        </View>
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
            <View style={styles.kpiRow}>
              <View style={styles.kpiCell}>
                <NativeText variant="caption" tone="secondary">
                  {t('studio.newsletters_clicks', 'Clics')}
                </NativeText>
                <NativeText variant="title" tabularNums>
                  {formatStudioCount(statsQuery.data?.clicks ?? 0)}
                </NativeText>
              </View>
              <View style={[styles.kpiDividerV, { backgroundColor: palette.creatorBorder }]} />
              <View style={styles.kpiCell}>
                <NativeText variant="caption" tone="secondary">
                  {t('studio.newsletters_unique', 'Destinataires uniques')}
                </NativeText>
                <NativeText variant="title" tabularNums>
                  {formatStudioCount(statsQuery.data?.uniqueRecipients ?? 0)}
                </NativeText>
              </View>
            </View>
            {(statsQuery.data?.links ?? []).length > 0 ? (
              <View style={[styles.linksBlock, { borderTopColor: palette.creatorBorder }]}>
                <NativeText variant="caption" tone="secondary">
                  {t('studio.newsletters_top_links', 'Liens les plus cliqués')}
                </NativeText>
                {(statsQuery.data?.links ?? []).slice(0, 4).map((link) => (
                  <View key={link.url} style={styles.linkRow}>
                    <NativeText variant="footnote" numberOfLines={1} style={styles.flex}>
                      {link.url}
                    </NativeText>
                    <NativeText variant="footnoteStrong" tone="secondary" tabularNums>
                      {formatStudioCount(link.clicks)}
                    </NativeText>
                  </View>
                ))}
              </View>
            ) : null}
          </>
        )}
      </View>

      {/* Action Digest */}
      <NativeButton
        label={t('studio.newsletter_digest', 'Générer un résumé (7 jours)')}
        variant="secondary"
        fullWidth
        loading={digesting}
        disabled={Boolean(busyIssue)}
        onPress={() => void createDigest()}
        icon={<Sparkles size={16} color={palette.primary} strokeWidth={2} />}
      />

      {/* Liste des numéros */}
      <NativeListSection
        title={t('studio.newsletters_title', 'Numéros')}
        footnote={
          !newslettersQuery.isPending && !newslettersQuery.isError && issues.length === 0
            ? t('studio.newsletters_empty', 'Aucun numéro de newsletter.')
            : undefined
        }
      >
        {newslettersQuery.isPending ? (
          <View style={styles.padMd}>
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
          issues.map((issue, index) => {
            const editable = issue.status === 'DRAFT' || issue.status === 'FAILED';
            const actions: NativeMenuAction[] = editable
              ? [
                  {
                    id: 'edit',
                    title: t('studio.edit', 'Modifier'),
                    icon: PenLine,
                    sfSymbol: 'pencil',
                  },
                  {
                    id: 'schedule',
                    title: issue.scheduledAt
                      ? t('studio.newsletter_reschedule', 'Reprogrammer')
                      : t('studio.newsletter_schedule', 'Programmer'),
                    icon: CalendarClock,
                    sfSymbol: 'calendar.badge.clock',
                  },
                  {
                    id: 'send',
                    title: t('studio.newsletter_send', 'Envoyer'),
                    icon: Send,
                    sfSymbol: 'paperplane',
                  },
                  {
                    id: 'delete',
                    title: t('studio.delete', 'Supprimer'),
                    icon: Trash2,
                    sfSymbol: 'trash',
                    destructive: true,
                  },
                ]
              : [];

            return (
              <View key={issue.id}>
                <NativeListRow
                  label={issue.subject}
                  description={[
                    formatStudioDateTime(issue.sentAt ?? issue.createdAt),
                    t('studio.newsletter_recipients', '{sent}/{total} envoyés', {
                      sent: String(issue.sentCount ?? 0),
                      total: String(issue.totalRecipients ?? 0),
                    }),
                    editable && issue.scheduledAt
                      ? t('studio.newsletter_scheduled_for', 'Programmé le {date}', {
                          date: formatStudioDateTime(issue.scheduledAt),
                        })
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  right={
                    <View style={styles.issueRight}>
                      <NativeBadge label={issue.status} tone={issueStatusTone(issue.status)} />
                      {editable ? (
                        <NativeDropdownMenu
                          title={issue.subject}
                          actions={actions}
                          disabled={Boolean(busyIssue) || scheduling}
                          onSelect={(actionId) => {
                            if (actionId === 'edit') openEdit(issue);
                            else if (actionId === 'schedule') openSchedule(issue);
                            else if (actionId === 'send') confirmSend(issue.id, issue.subject);
                            else if (actionId === 'delete') confirmDelete(issue.id, issue.subject);
                          }}
                        >
                          <View
                            style={[
                              styles.moreButton,
                              { backgroundColor: palette.surfaceElevated },
                            ]}
                            accessibilityRole="button"
                            accessibilityLabel={t('studio.newsletter_actions', 'Actions du numéro')}
                          >
                            <Ellipsis size={16} color={palette.textSecondary} strokeWidth={2} />
                          </View>
                        </NativeDropdownMenu>
                      ) : null}
                    </View>
                  }
                  onPress={editable ? () => openEdit(issue) : undefined}
                  accessibilityLabel={issue.subject}
                />
                {index < issues.length - 1 ? <NativeListSeparator /> : null}
              </View>
            );
          })
        )}
      </NativeListSection>

      {/* Sheet Création / Édition */}
      <NativeSheet
        visible={composeOpen}
        onClose={() => {
          if (!saving) resetForm();
        }}
        title={
          editingId
            ? t('studio.newsletter_edit_title', 'Modifier le brouillon')
            : t('studio.newsletter_new_title', 'Nouveau brouillon')
        }
        bottomInset={insets.bottom}
        cancelLabel={t('common.cancel', 'Annuler')}
        closeAccessibilityLabel={t('common.close', 'Fermer')}
      >
        <View style={styles.sheetForm}>
          {formError ? <NativeInlineMessage message={formError} tone="danger" /> : null}
          <NativeDropdownMenu
            title={t('studio.newsletter_article_pick', 'Choisir un article')}
            actions={[
              {
                id: '',
                title: t('studio.newsletter_article_none', 'Sans article (message libre Pro)'),
                selected: !articleId,
              },
              ...(articlesQuery.data ?? []).map((article) => ({
                id: article.id,
                title: article.title,
                selected: articleId === article.id,
              })),
            ]}
            disabled={saving}
            onSelect={selectArticle}
          >
            <NativeButton
              label={
                articleId
                  ? t('studio.newsletter_article_selected', 'Article : {title}', {
                      title:
                        (articlesQuery.data ?? []).find((item) => item.id === articleId)?.title ??
                        '',
                    })
                  : t('studio.newsletter_article_choose', 'Choisir un article à annoncer')
              }
              variant="secondary"
              fullWidth
            />
          </NativeDropdownMenu>
          <NativeTextField
            label={t('studio.newsletter_subject', 'Sujet')}
            value={subject}
            onChangeText={setSubject}
            placeholder={t('studio.newsletter_subject_placeholder', 'Objet de l’e-mail')}
            maxLength={200}
            editable={!saving}
          />
          <NativeTextField
            label={t('studio.newsletter_preview', 'Texte d’aperçu (optionnel)')}
            value={previewText}
            onChangeText={setPreviewText}
            placeholder={t('studio.newsletter_preview_placeholder', 'Aperçu dans la boîte mail')}
            maxLength={200}
            editable={!saving}
          />
          <NativeTextField
            label={t('studio.newsletter_html', 'Contenu (HTML ou texte)')}
            value={html}
            onChangeText={setHtml}
            placeholder={t('studio.newsletter_html_placeholder', 'Contenu de la newsletter…')}
            multiline
            editable={!saving}
            inputStyle={styles.htmlInput}
          />
          <NativeButton
            label={
              editingId
                ? t('studio.newsletter_update', 'Enregistrer les modifications')
                : t('studio.newsletter_save', 'Enregistrer le brouillon')
            }
            onPress={() => void saveNewsletter()}
            loading={saving}
            fullWidth
          />
        </View>
      </NativeSheet>

      {/* Sheet Programmation avec NativeDateTimePicker */}
      <NativeSheet
        visible={Boolean(scheduleTarget)}
        onClose={() => {
          if (!scheduling) {
            setScheduleTarget(null);
            setScheduleError(null);
          }
        }}
        title={t('studio.newsletter_schedule_title', 'Programmer l’envoi')}
        subtitle={scheduleTarget?.subject}
        bottomInset={insets.bottom}
        cancelLabel={t('common.cancel', 'Annuler')}
        closeAccessibilityLabel={t('common.close', 'Fermer')}
      >
        <View style={styles.sheetForm}>
          {scheduleError ? <NativeInlineMessage message={scheduleError} tone="danger" /> : null}
          <NativeDateTimePicker
            label={t('studio.newsletter_schedule_date', 'Date et heure d’envoi')}
            value={scheduleDate}
            mode="datetime"
            minimumDate={new Date()}
            locale={getActiveLocale()}
            disabled={scheduling}
            onChange={(next) => {
              setScheduleDate(next);
              setScheduleError(null);
            }}
          />
          <NativeButton
            label={t('studio.newsletter_schedule_submit', 'Programmer')}
            onPress={() => void submitSchedule()}
            loading={scheduling}
            disabled={Boolean(busyIssue)}
            fullWidth
          />
          {scheduleTarget?.hasExisting ? (
            <NativeButton
              label={t('studio.newsletter_schedule_cancel', 'Annuler la programmation')}
              variant="outline"
              onPress={() => void cancelSchedule(scheduleTarget.id)}
              loading={
                busyIssue?.id === scheduleTarget.id && busyIssue.action === 'cancel-schedule'
              }
              disabled={Boolean(busyIssue) || scheduling}
              fullWidth
            />
          ) : null}
        </View>
      </NativeSheet>
    </>
  );
}

export function StudioNewslettersScreen() {
  const { palette } = useNativeTheme();
  const params = useLocalSearchParams<{ compose?: string }>();
  const { publisherId, isCreator, isLoading, refetch } = useStudioWorkspace();
  const [composeOpen, setComposeOpen] = useState(params.compose === '1');
  const allowed = Boolean(publisherId) && isCreator;

  useEffect(() => {
    if (params.compose === '1' && allowed) {
      setComposeOpen(true);
    }
  }, [params.compose, allowed]);

  return (
    <StudioScreenShell
      title={t('studio.newsletters_title', 'Newsletters')}
      subtitle={t('studio.newsletters_subtitle', 'Diffusion et clics')}
      headerRight={
        allowed ? (
          <LiquidElasticButton
            size={42}
            borderRadius={21}
            accessibilityLabel={t('studio.newsletter_new', 'Nouvelle newsletter')}
            onPress={() => {
              playHaptic('Light');
              setComposeOpen(true);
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
        <NewslettersContent
          publisherId={publisherId}
          composeOpen={composeOpen}
          setComposeOpen={setComposeOpen}
        />
      ) : null}
    </StudioScreenShell>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    minWidth: 0,
  },
  padMd: {
    paddingVertical: Spacing.md,
  },
  statsCard: {
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  statsHeader: {
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  kpiRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  kpiCell: {
    flex: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 2,
  },
  kpiDividerV: {
    width: StyleSheet.hairlineWidth,
  },
  linksBlock: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  issueRight: {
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
  sheetForm: {
    gap: Spacing.sm,
    paddingTop: 4,
  },
  htmlInput: {
    minHeight: 140,
    textAlignVertical: 'top',
  },
});
