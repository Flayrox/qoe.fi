// =====================================================================
// ⚖️ AppealsScreen — Recours de modération (mobile)
// =====================================================================
// Suivi des dossiers de recours (GET /v1/appeals), détail avec messages
// (GET /v1/appeals/{id}), ouverture d'un recours pour son compte
// (POST /v1/appeals) et réponse dans un dossier ouvert
// (POST /v1/appeals/{id}/messages). Aucun pixel de tracking.
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { formatDate } from '@qoe/formatters';
import { getI18n } from '@qoe/i18n/core';
import type { StudioAppeal } from '@qoe/sdk/mobile';

import {
  NativeBadge,
  NativeButton,
  NativeCard,
  NativeEmptyState,
  NativeErrorState,
  NativeInlineMessage,
  NativeLoadingState,
  NativeText,
  NativeTextField,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { SettingsScreenShell, SettingsSection } from '@/features/settings/settings-ui';
import { useMe } from '@/hooks/use-me';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

function formatAppealDate(iso: string | null | undefined, locale: string): string {
  if (!iso) return '';
  return formatDate(iso, { day: 'numeric', month: 'short', year: 'numeric' }, locale);
}

function statusLabel(status: string): string {
  switch (status) {
    case 'open':
      return t('appeals.status_open', 'Ouvert');
    case 'under_review':
      return t('appeals.status_review', 'En cours d’examen');
    case 'decided':
      return t('appeals.status_decided', 'Décidé');
    default:
      return status;
  }
}

function outcomeLabel(outcome?: string | null): string | null {
  if (outcome === 'upheld') return t('appeals.outcome_upheld', 'Mesure confirmée');
  if (outcome === 'overturned') return t('appeals.outcome_overturned', 'Mesure annulée');
  return null;
}

function statusTone(
  status: string,
  outcome?: string | null
): 'warning' | 'info' | 'success' | 'neutral' {
  if (status === 'decided') return outcome === 'overturned' ? 'success' : 'neutral';
  if (status === 'under_review') return 'info';
  return 'warning';
}

function apiError(err: { status?: number; error: string }, fallback: string): string {
  switch (err.status) {
    case 404:
      return t('appeals.error_nothing', 'Aucune mesure à contester pour le moment.');
    case 409:
      return t('appeals.error_already', 'Un recours est déjà ouvert pour cette mesure.');
    case 410:
      return t('appeals.error_closed', 'Ce recours est clos et ne peut plus recevoir de message.');
    default:
      return err.error || fallback;
  }
}

export function AppealsScreen() {
  const { palette } = useNativeTheme();
  const locale = getI18n().locale || 'fr';
  const queryClient = useQueryClient();
  const { data: me } = useMe();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [openForm, setOpenForm] = useState(false);
  const [openMessage, setOpenMessage] = useState('');
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);

  const [replyBody, setReplyBody] = useState('');
  const [replying, setReplying] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ['appeals', 'list'],
    queryFn: async () => {
      const res = await apiClient.getAppeals({ limit: 50 });
      if (!res.ok) throw new Error(res.error);
      return res.data.items ?? [];
    },
    staleTime: 30_000,
  });

  const detailQuery = useQuery({
    queryKey: ['appeals', 'detail', selectedId],
    queryFn: async () => {
      if (!selectedId) throw new Error('missing id');
      const res = await apiClient.getAppeal(selectedId);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    enabled: Boolean(selectedId),
    staleTime: 15_000,
  });

  useEffect(() => {
    setReplyBody('');
    setReplyError(null);
  }, [selectedId]);

  const appeals: StudioAppeal[] = listQuery.data ?? [];
  const detail: StudioAppeal | undefined = detailQuery.data;

  const submitOpen = async () => {
    const message = openMessage.trim();
    if (!message || !me?.id || opening) return;
    setOpening(true);
    setOpenError(null);
    const res = await apiClient.openAppeal({
      subjectType: 'user',
      subjectId: me.id,
      message,
    });
    setOpening(false);
    if (!res.ok) {
      playHaptic('Error');
      const text = apiError(res, t('appeals.open_error', 'Ouverture du recours impossible.'));
      setOpenError(text);
      Toast.show(text, 'error');
      return;
    }
    playHaptic('Success');
    setOpenMessage('');
    setOpenForm(false);
    Toast.show(
      t('appeals.opened', 'Recours ouvert. Vous serez notifié de la décision.'),
      'success'
    );
    await queryClient.invalidateQueries({ queryKey: ['appeals'] });
    if (res.data?.id) setSelectedId(res.data.id);
  };

  const submitReply = async () => {
    if (!selectedId) return;
    const body = replyBody.trim();
    if (!body || replying) return;
    setReplying(true);
    setReplyError(null);
    const res = await apiClient.addAppealMessage(selectedId, body);
    setReplying(false);
    if (!res.ok) {
      playHaptic('Error');
      const text = apiError(res, t('appeals.reply_error', 'Message non envoyé.'));
      setReplyError(text);
      return;
    }
    playHaptic('Success');
    setReplyBody('');
    await queryClient.invalidateQueries({ queryKey: ['appeals'] });
  };

  const detailClosed = detail?.status === 'decided';

  return (
    <SettingsScreenShell
      title={t('appeals.title', 'Recours de modération')}
      subtitle={t('appeals.subtitle', 'Contester une mesure et suivre vos dossiers')}
      keyboardAware
    >
      <SettingsSection title={t('appeals.open_section', 'Ouvrir un recours')}>
        <View style={styles.pad}>
          {!openForm ? (
            <>
              <NativeText variant="footnote" tone="secondary">
                {t(
                  'appeals.open_desc',
                  'Si une mesure de modération vise votre compte, vous pouvez demander un réexamen. La décision ne lève rien automatiquement.'
                )}
              </NativeText>
              <NativeButton
                label={t('appeals.open_button', 'Ouvrir un recours')}
                onPress={() => {
                  playHaptic('Light');
                  setOpenError(null);
                  setOpenForm(true);
                }}
                variant="primary"
                size="md"
                fullWidth
                accessibilityLabel={t('appeals.open_button', 'Ouvrir un recours')}
              />
            </>
          ) : (
            <>
              <NativeTextField
                label={t('appeals.message_label', 'Message à l’équipe de modération')}
                value={openMessage}
                onChangeText={setOpenMessage}
                placeholder={t(
                  'appeals.message_placeholder',
                  'Expliquez votre situation et joignez tout élément utile.'
                )}
                accessibilityLabel={t('appeals.message_label', 'Message à l’équipe de modération')}
                multiline
                editable={!opening}
              />
              {openError ? <NativeInlineMessage message={openError} tone="danger" /> : null}
              <View style={styles.actions}>
                <NativeButton
                  label={t('common.cancel', 'Annuler')}
                  onPress={() => {
                    setOpenForm(false);
                    setOpenError(null);
                  }}
                  variant="outline"
                  size="md"
                  disabled={opening}
                  accessibilityLabel={t('common.cancel', 'Annuler')}
                />
                <NativeButton
                  label={t('appeals.submit', 'Envoyer le recours')}
                  onPress={() => void submitOpen()}
                  variant="primary"
                  size="md"
                  loading={opening}
                  disabled={!openMessage.trim() || !me?.id}
                  accessibilityLabel={t('appeals.submit', 'Envoyer le recours')}
                />
              </View>
            </>
          )}
        </View>
      </SettingsSection>

      {selectedId ? (
        <SettingsSection title={t('appeals.detail_section', 'Dossier de recours')}>
          <View style={styles.pad}>
            <NativeButton
              label={t('appeals.back', 'Retour à mes recours')}
              onPress={() => setSelectedId(null)}
              variant="ghost"
              size="sm"
              accessibilityLabel={t('appeals.back', 'Retour à mes recours')}
              style={styles.backButton}
            />
            {detailQuery.isPending ? (
              <NativeLoadingState label={t('common.loading', 'Chargement...')} />
            ) : detailQuery.isError || !detail ? (
              <NativeErrorState
                message={t('appeals.detail_error', 'Impossible de charger ce dossier.')}
                onRetry={() => void detailQuery.refetch()}
                retryLabel={t('common.retry', 'Réessayer')}
              />
            ) : (
              <>
                <View style={styles.detailHeader}>
                  <NativeBadge
                    label={statusLabel(detail.status)}
                    tone={statusTone(detail.status, detail.outcome)}
                  />
                  {outcomeLabel(detail.outcome) ? (
                    <NativeBadge
                      label={outcomeLabel(detail.outcome) ?? ''}
                      tone={detail.outcome === 'overturned' ? 'success' : 'neutral'}
                    />
                  ) : null}
                </View>
                <NativeText variant="footnote" tone="secondary">
                  {t('appeals.opened_on', 'Ouvert le {date}', {
                    date: formatAppealDate(detail.createdAt, locale),
                  })}
                  {detail.dueAt
                    ? ` · ${t('appeals.due_on', 'Réponse visée avant le {date}', {
                        date: formatAppealDate(detail.dueAt, locale),
                      })}`
                    : ''}
                </NativeText>
                {detail.staffNote ? (
                  <NativeCard variant="outlined" padding="sm">
                    <NativeText variant="footnoteStrong">
                      {t('appeals.staff_note', 'Note de l’équipe')}
                    </NativeText>
                    <NativeText variant="footnote" tone="secondary">
                      {detail.staffNote}
                    </NativeText>
                  </NativeCard>
                ) : null}

                {(detail.messages ?? []).length === 0 ? (
                  <NativeText variant="footnote" tone="secondary">
                    {t('appeals.no_messages', 'Aucun message pour ce dossier.')}
                  </NativeText>
                ) : (
                  <View style={styles.messages}>
                    {(detail.messages ?? []).map((message) => {
                      const mine = message.authorId === me?.id;
                      return (
                        <View
                          key={message.id}
                          style={[
                            styles.messageBubble,
                            {
                              backgroundColor: mine ? palette.surfaceElevated : palette.card,
                              borderColor: palette.border,
                            },
                          ]}
                        >
                          <NativeText variant="micro" tone="secondary">
                            {mine
                              ? t('appeals.author_you', 'Vous')
                              : t('appeals.author_staff', 'Équipe de modération')}
                            {message.createdAt
                              ? ` · ${formatAppealDate(message.createdAt, locale)}`
                              : ''}
                          </NativeText>
                          <NativeText variant="footnote">{message.body}</NativeText>
                        </View>
                      );
                    })}
                  </View>
                )}

                {detailClosed ? (
                  <NativeText variant="footnote" tone="secondary">
                    {t(
                      'appeals.closed_note',
                      'Ce recours est clos : il n’accepte plus de nouveau message.'
                    )}
                  </NativeText>
                ) : (
                  <>
                    <NativeTextField
                      label={t('appeals.reply_label', 'Ajouter un message')}
                      value={replyBody}
                      onChangeText={setReplyBody}
                      placeholder={t(
                        'appeals.reply_placeholder',
                        'Précisez un élément ou répondez à l’équipe…'
                      )}
                      accessibilityLabel={t('appeals.reply_label', 'Ajouter un message')}
                      multiline
                      editable={!replying}
                    />
                    {replyError ? <NativeInlineMessage message={replyError} tone="danger" /> : null}
                    <NativeButton
                      label={t('appeals.reply_send', 'Envoyer le message')}
                      onPress={() => void submitReply()}
                      variant="primary"
                      size="md"
                      loading={replying}
                      disabled={!replyBody.trim()}
                      fullWidth
                      accessibilityLabel={t('appeals.reply_send', 'Envoyer le message')}
                    />
                  </>
                )}
              </>
            )}
          </View>
        </SettingsSection>
      ) : (
        <SettingsSection title={t('appeals.list_section', 'Mes recours')}>
          {listQuery.isPending ? (
            <NativeLoadingState label={t('common.loading', 'Chargement...')} />
          ) : listQuery.isError ? (
            <NativeErrorState
              message={t('appeals.list_error', 'Impossible de charger vos recours.')}
              onRetry={() => void listQuery.refetch()}
              retryLabel={t('common.retry', 'Réessayer')}
            />
          ) : appeals.length === 0 ? (
            <NativeEmptyState message={t('appeals.empty', 'Vous n’avez ouvert aucun recours.')} />
          ) : (
            <View style={styles.list}>
              {appeals.map((appeal) => (
                <NativeCard
                  key={appeal.id}
                  variant="outlined"
                  padding="md"
                  onPress={() => {
                    playHaptic('Selection');
                    setSelectedId(appeal.id);
                  }}
                >
                  <View style={styles.rowBetween}>
                    <NativeText variant="bodyStrong">
                      {t('appeals.subject_account', 'Compte')}
                    </NativeText>
                    <NativeBadge
                      label={statusLabel(appeal.status)}
                      tone={statusTone(appeal.status, appeal.outcome)}
                      size="sm"
                    />
                  </View>
                  <NativeText variant="caption" tone="secondary">
                    {t('appeals.opened_on', 'Ouvert le {date}', {
                      date: formatAppealDate(appeal.createdAt, locale),
                    })}
                    {appeal.staffNote ? ` · ${appeal.staffNote.slice(0, 80)}` : ''}
                  </NativeText>
                </NativeCard>
              ))}
            </View>
          )}
        </SettingsSection>
      )}
    </SettingsScreenShell>
  );
}

const styles = StyleSheet.create({
  pad: {
    padding: Spacing.three,
    gap: Spacing.two,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: Spacing.two,
    flexWrap: 'wrap',
  },
  backButton: {
    alignSelf: 'flex-start',
  },
  detailHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  messages: {
    gap: Spacing.two,
  },
  messageBubble: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Spacing.two,
    padding: Spacing.two,
    gap: 4,
  },
  list: {
    padding: Spacing.three,
    gap: Spacing.two,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
});
