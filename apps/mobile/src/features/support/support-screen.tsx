// =====================================================================
// 🛟 SupportScreen — Aide, Tickets Support & Recours (/support)
// =====================================================================
// Unifie :
//   - Accès direct vers /settings/appeals (recours de modération)
//   - Base d'articles d'aide (GET /v1/support/articles)
//   - Liste & détail des tickets (GET /v1/support/tickets/{id} + messages)
//   - NativeSheet « Nouveau ticket » (POST /v1/support/tickets)
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  LifeBuoy,
  MessageSquare,
  Plus,
  Scale,
  Send,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  NativeBadge,
  NativeButton,
  NativeCard,
  NativeEmptyState,
  NativeErrorState,
  NativeFilterChip,
  NativeIconButton,
  NativeInlineMessage,
  NativeKeyboardAwareScrollView,
  NativeLoadingState,
  NativeSheet,
  NativeStickyTabs,
  NativeText,
  NativeTextField,
  Toast,
  useNativeTheme,
  type NativeStickyTabItem,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useMe } from '@/hooks/use-me';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { platformHostname } from '@/lib/links';
import { getLandingAppUrl } from '@qoe/config/legal';
import { SUPPORT_KINDS, type SupportArticle, type SupportTicket } from '@qoe/sdk/mobile';

import {
  canSubmitSupportTicket,
  formatSupportDate,
  getActiveSupportLocale,
  localizedSupportArticle,
  supportKindLabel,
  supportStatusTone,
  type SupportTab,
} from './support-helpers';

export function SupportScreen() {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const locale = getActiveSupportLocale();

  const [tab, setTab] = useState<SupportTab>('tickets');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [expandedArticleId, setExpandedArticleId] = useState<string | null>(null);

  // Nouveau ticket (NativeSheet)
  const [createOpen, setCreateOpen] = useState(false);
  const [kind, setKind] = useState<string>('other');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Réponse à un ticket
  const [replyBody, setReplyBody] = useState('');
  const [replying, setReplying] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  const ticketsQuery = useQuery({
    queryKey: ['support', 'tickets'],
    queryFn: async () => {
      const res = await apiClient.getSupportTickets({ limit: 50 });
      if (!res.ok) throw new Error(res.error);
      return res.data.items ?? [];
    },
    staleTime: 30_000,
  });

  const detailQuery = useQuery({
    queryKey: ['support', 'ticket', selectedTicketId],
    queryFn: async () => {
      if (!selectedTicketId) throw new Error('missing id');
      const res = await apiClient.getSupportTicket(selectedTicketId);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    enabled: Boolean(selectedTicketId),
    staleTime: 15_000,
  });

  const articlesQuery = useQuery({
    queryKey: ['support', 'articles'],
    queryFn: async () => {
      const res = await apiClient.getSupportArticles();
      if (!res.ok) throw new Error(res.error);
      return (res.data.items ?? [])
        .filter((item) => item.published !== false)
        .sort((a, b) => a.position - b.position);
    },
    staleTime: 5 * 60_000,
  });

  const tickets = ticketsQuery.data ?? [];
  const articles = articlesQuery.data ?? [];
  const detail: SupportTicket | undefined = detailQuery.data;

  const statusLabel = (status: string) => {
    switch (status) {
      case 'open':
        return t('support.status_open', 'Ouvert');
      case 'under_review':
        return t('support.status_review', 'Pris en main');
      case 'closed':
        return t('support.status_closed', 'Clos');
      default:
        return status;
    }
  };

  const tabs: readonly NativeStickyTabItem<SupportTab>[] = useMemo(
    () => [
      {
        key: 'tickets',
        label: t('support.tab_tickets', 'Mes tickets'),
        badge: tickets.length > 0 ? tickets.length : undefined,
      },
      {
        key: 'help',
        label: t('support.tab_help', 'Centre d’aide'),
        badge: articles.length > 0 ? articles.length : undefined,
      },
    ],
    [tickets.length, articles.length]
  );

  const openCreateSheet = () => {
    playHaptic('Light');
    setCreateError(null);
    setCreateOpen(true);
  };

  const handleCreateTicket = async () => {
    if (!canSubmitSupportTicket(subject, message) || creating) return;
    setCreating(true);
    setCreateError(null);
    const res = await apiClient.openSupportTicket({
      kind,
      subject: subject.trim(),
      message: message.trim(),
    });
    setCreating(false);
    if (!res.ok) {
      const text =
        res.status === 409
          ? t('support.error_duplicate', 'Un ticket est déjà ouvert pour ce motif.')
          : res.error || t('support.error_create', 'Ouverture du ticket impossible.');
      setCreateError(text);
      playHaptic('Error');
      return;
    }
    playHaptic('Success');
    setSubject('');
    setMessage('');
    setKind('other');
    setCreateOpen(false);
    Toast.show(t('support.created', 'Ticket ouvert — notre équipe va vous répondre.'), 'success');
    await queryClient.invalidateQueries({ queryKey: ['support', 'tickets'] });
    setTab('tickets');
    if (res.data?.id) {
      setSelectedTicketId(res.data.id);
    }
  };

  const handleReply = async () => {
    if (!selectedTicketId) return;
    const body = replyBody.trim();
    if (!body || replying) return;
    setReplying(true);
    setReplyError(null);
    const res = await apiClient.addSupportTicketMessage(selectedTicketId, body);
    setReplying(false);
    if (!res.ok) {
      const text =
        res.status === 410
          ? t('support.error_closed', 'Ce ticket est clos et n’accepte plus de message.')
          : res.error || t('support.error_reply', 'Message non envoyé.');
      setReplyError(text);
      playHaptic('Error');
      return;
    }
    playHaptic('Success');
    setReplyBody('');
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['support', 'ticket', selectedTicketId] }),
      queryClient.invalidateQueries({ queryKey: ['support', 'tickets'] }),
    ]);
  };

  const topOffset = insets.top + 60;

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <CustomSubHeader
        title={t('support.title', 'Aide & Support')}
        subtitle={t('support.subtitle', 'Assistance, tickets et recours')}
        rightComponent={
          <NativeIconButton
            icon={<Plus size={20} color={palette.text} strokeWidth={2.2} />}
            accessibilityLabel={t('support.new_ticket', 'Nouveau ticket')}
            onPress={openCreateSheet}
          />
        }
      />

      <View
        style={[styles.tabsWrap, { paddingTop: topOffset, backgroundColor: palette.background }]}
      >
        <NativeStickyTabs
          items={tabs}
          value={tab}
          onChange={(next) => {
            playHaptic('Selection');
            setTab(next);
            if (next !== 'tickets') {
              setSelectedTicketId(null);
              setReplyBody('');
              setReplyError(null);
            }
          }}
        />
      </View>

      <NativeKeyboardAwareScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 16) + Spacing.lg },
        ]}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
      >
        {/* Accès direct Recours de modération */}
        <NativeCard
          variant="outlined"
          padding="md"
          onPress={() => {
            playHaptic('Light');
            router.push('/settings/appeals');
          }}
          style={styles.appealsCard}
          accessibilityLabel={t('support.appeals_title', 'Recours de modération')}
        >
          <View style={[styles.iconTile, { backgroundColor: palette.primarySoft }]}>
            <Scale size={18} color={palette.primary} strokeWidth={2} />
          </View>
          <View style={styles.flexShrink}>
            <NativeText variant="bodyStrong">
              {t('support.appeals_title', 'Recours de modération')}
            </NativeText>
            <NativeText variant="caption" tone="secondary">
              {t('support.appeals_desc', 'Contester une mesure visant votre compte ou un contenu.')}
            </NativeText>
          </View>
          <ChevronRight size={18} color={palette.textTertiary} strokeWidth={2} />
        </NativeCard>

        {tab === 'tickets' ? (
          selectedTicketId ? (
            <View style={styles.section}>
              <NativeButton
                label={t('support.back_to_list', 'Retour aux tickets')}
                variant="ghost"
                size="sm"
                icon={<ArrowLeft size={16} color={palette.text} strokeWidth={2} />}
                onPress={() => {
                  playHaptic('Light');
                  setSelectedTicketId(null);
                  setReplyBody('');
                  setReplyError(null);
                }}
                style={styles.selfStart}
              />

              {detailQuery.isPending ? (
                <NativeLoadingState label={t('common.loading', 'Chargement...')} />
              ) : detailQuery.isError || !detail ? (
                <NativeErrorState
                  message={t('support.detail_error', 'Impossible de charger ce ticket.')}
                  onRetry={() => void detailQuery.refetch()}
                  retryLabel={t('common.retry', 'Réessayer')}
                />
              ) : (
                <NativeCard variant="outlined" padding="md" style={styles.detailCard}>
                  <View style={styles.badgeRow}>
                    <NativeBadge
                      label={statusLabel(detail.status)}
                      tone={supportStatusTone(detail.status)}
                      size="sm"
                    />
                    <NativeBadge label={supportKindLabel(detail.kind)} tone="outline" size="sm" />
                  </View>

                  <NativeText variant="subheading">{detail.subject}</NativeText>
                  <NativeText variant="micro" tone="tertiary">
                    {t('support.opened_on', 'Ouvert le {date}', {
                      date: formatSupportDate(detail.createdAt),
                    })}
                  </NativeText>

                  <View style={[styles.divider, { backgroundColor: palette.border }]} />

                  {(detail.messages ?? []).length === 0 ? (
                    <NativeText variant="footnote" tone="secondary">
                      {t('support.no_messages', 'Aucun message dans ce ticket.')}
                    </NativeText>
                  ) : (
                    <View style={styles.messageList}>
                      {(detail.messages ?? []).map((msg) => {
                        const mine = msg.authorId === me?.id || msg.authorId === detail.openedBy;
                        return (
                          <View
                            key={msg.id}
                            style={[
                              styles.messageBubble,
                              {
                                backgroundColor: mine
                                  ? palette.surfaceElevated
                                  : palette.backgroundElement,
                                borderColor: palette.border,
                                alignSelf: mine ? 'flex-end' : 'flex-start',
                              },
                            ]}
                          >
                            <NativeText variant="micro" tone="tertiary">
                              {mine
                                ? t('support.author_you', 'Vous')
                                : t('support.author_team', 'Équipe Qoe')}
                              {msg.createdAt ? ` · ${formatSupportDate(msg.createdAt)}` : ''}
                            </NativeText>
                            <NativeText variant="footnote">{msg.body}</NativeText>
                          </View>
                        );
                      })}
                    </View>
                  )}

                  {detail.status === 'closed' ? (
                    <NativeInlineMessage
                      tone="info"
                      message={t(
                        'support.closed_hint',
                        'Ce ticket est clos. Ouvrez un nouveau ticket si besoin.'
                      )}
                    />
                  ) : (
                    <View style={styles.replyBox}>
                      <NativeTextField
                        label={t('support.reply_label', 'Répondre')}
                        value={replyBody}
                        onChangeText={setReplyBody}
                        placeholder={t('support.reply_placeholder', 'Ajoutez une précision…')}
                        multiline
                        editable={!replying}
                      />
                      {replyError ? (
                        <NativeInlineMessage tone="danger" message={replyError} />
                      ) : null}
                      <NativeButton
                        label={t('support.send_reply', 'Envoyer')}
                        variant="primary"
                        size="md"
                        fullWidth
                        loading={replying}
                        disabled={!replyBody.trim()}
                        icon={<Send size={16} color={palette.onPrimary} strokeWidth={2} />}
                        onPress={() => void handleReply()}
                      />
                    </View>
                  )}
                </NativeCard>
              )}
            </View>
          ) : (
            <View style={styles.section}>
              <NativeButton
                label={t('support.new_ticket', 'Nouveau ticket')}
                variant="primary"
                size="md"
                fullWidth
                icon={<Plus size={18} color={palette.onPrimary} strokeWidth={2.2} />}
                onPress={openCreateSheet}
              />

              {ticketsQuery.isPending ? (
                <NativeLoadingState label={t('common.loading', 'Chargement...')} />
              ) : ticketsQuery.isError ? (
                <NativeErrorState
                  message={t('support.list_error', 'Impossible de charger vos tickets.')}
                  onRetry={() => void ticketsQuery.refetch()}
                  retryLabel={t('common.retry', 'Réessayer')}
                />
              ) : tickets.length === 0 ? (
                <NativeEmptyState
                  icon={<LifeBuoy size={28} color={palette.primary} strokeWidth={1.85} />}
                  title={t('support.empty_title', 'Aucun ticket')}
                  message={t(
                    'support.empty_desc',
                    'Ouvrez un ticket pour contacter notre équipe ou consultez le centre d’aide.'
                  )}
                />
              ) : (
                <View style={styles.list}>
                  {tickets.map((ticket) => (
                    <NativeCard
                      key={ticket.id}
                      variant="outlined"
                      padding="md"
                      onPress={() => {
                        playHaptic('Light');
                        setSelectedTicketId(ticket.id);
                      }}
                      style={styles.ticketCard}
                    >
                      <View style={styles.badgeRow}>
                        <NativeBadge
                          label={statusLabel(ticket.status)}
                          tone={supportStatusTone(ticket.status)}
                          size="sm"
                        />
                        <NativeBadge
                          label={supportKindLabel(ticket.kind)}
                          tone="outline"
                          size="sm"
                        />
                        <NativeText variant="micro" tone="tertiary" style={styles.dateRight}>
                          {formatSupportDate(ticket.createdAt)}
                        </NativeText>
                      </View>
                      <View style={styles.ticketTitleRow}>
                        <NativeText
                          variant="bodyStrong"
                          numberOfLines={2}
                          style={styles.flexShrink}
                        >
                          {ticket.subject}
                        </NativeText>
                        <MessageSquare size={16} color={palette.textTertiary} strokeWidth={1.85} />
                      </View>
                    </NativeCard>
                  ))}
                </View>
              )}
            </View>
          )
        ) : (
          <View style={styles.section}>
            {articlesQuery.isPending ? (
              <NativeLoadingState label={t('common.loading', 'Chargement...')} />
            ) : articlesQuery.isError ? (
              <NativeErrorState
                message={t('support.articles_error', 'Impossible de charger les articles d’aide.')}
                onRetry={() => void articlesQuery.refetch()}
                retryLabel={t('common.retry', 'Réessayer')}
              />
            ) : articles.length === 0 ? (
              <NativeEmptyState
                icon={<BookOpen size={28} color={palette.primary} strokeWidth={1.85} />}
                message={t('support.articles_empty', 'Aucun article d’aide disponible.')}
              />
            ) : (
              <View style={styles.list}>
                {articles.map((article: SupportArticle) => {
                  const content = localizedSupportArticle(article, locale);
                  const expanded = expandedArticleId === article.id;
                  return (
                    <NativeCard
                      key={article.id}
                      variant="outlined"
                      padding="md"
                      onPress={() => {
                        playHaptic('Selection');
                        setExpandedArticleId(expanded ? null : article.id);
                      }}
                      style={styles.articleCard}
                    >
                      <View style={styles.articleHeader}>
                        <NativeText variant="bodyStrong" style={styles.flexShrink}>
                          {content.title}
                        </NativeText>
                        {expanded ? (
                          <ChevronUp size={18} color={palette.textSecondary} strokeWidth={2} />
                        ) : (
                          <ChevronDown size={18} color={palette.textSecondary} strokeWidth={2} />
                        )}
                      </View>
                      {expanded ? (
                        <NativeText variant="footnote" tone="secondary">
                          {content.body}
                        </NativeText>
                      ) : null}
                    </NativeCard>
                  );
                })}
              </View>
            )}

            <NativeButton
              label={t('support.open_web_help', 'Ouvrir le centre d’aide web')}
              variant="outline"
              size="md"
              fullWidth
              icon={<ExternalLink size={16} color={palette.text} strokeWidth={1.85} />}
              onPress={() =>
                void WebBrowser.openBrowserAsync(`${getLandingAppUrl(platformHostname())}/support`)
              }
            />
          </View>
        )}
      </NativeKeyboardAwareScrollView>

      {/* Feuille « Nouveau ticket » */}
      <NativeSheet
        visible={createOpen}
        onClose={() => setCreateOpen(false)}
        title={t('support.new_ticket_title', 'Nouveau ticket')}
        subtitle={t(
          'support.new_ticket_subtitle',
          'Décrivez votre demande, nous vous répondons ici.'
        )}
        bottomInset={insets.bottom}
      >
        <View style={styles.sheetForm}>
          <NativeText variant="footnoteStrong">{t('support.kind_label', 'Catégorie')}</NativeText>
          <View style={styles.kindGrid}>
            {SUPPORT_KINDS.map((item) => (
              <NativeFilterChip
                key={item.id}
                label={item.label}
                selected={kind === item.id}
                onPress={() => {
                  playHaptic('Selection');
                  setKind(item.id);
                }}
              />
            ))}
          </View>

          <NativeTextField
            label={t('support.subject_label', 'Sujet')}
            value={subject}
            onChangeText={setSubject}
            placeholder={t('support.subject_placeholder', 'Ex. Problème d’accès à mon compte')}
            maxLength={200}
            editable={!creating}
          />

          <NativeTextField
            label={t('support.message_label', 'Message')}
            value={message}
            onChangeText={setMessage}
            placeholder={t(
              'support.message_placeholder',
              'Expliquez le problème rencontré et les étapes pour le reproduire.'
            )}
            multiline
            editable={!creating}
          />

          {createError ? <NativeInlineMessage tone="danger" message={createError} /> : null}

          <NativeButton
            label={t('support.submit_ticket', 'Envoyer le ticket')}
            variant="primary"
            size="lg"
            fullWidth
            loading={creating}
            disabled={!canSubmitSupportTicket(subject, message)}
            onPress={() => void handleCreateTicket()}
          />
        </View>
      </NativeSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  tabsWrap: {
    zIndex: 10,
  },
  content: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    gap: Spacing.three,
  },
  appealsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  iconTile: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flexShrink: {
    flex: 1,
    minWidth: 0,
  },
  section: {
    gap: Spacing.three,
  },
  list: {
    gap: Spacing.two,
  },
  selfStart: {
    alignSelf: 'flex-start',
  },
  ticketCard: {
    gap: Spacing.two,
  },
  ticketTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  dateRight: {
    marginLeft: 'auto',
  },
  detailCard: {
    gap: Spacing.two,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  messageList: {
    gap: Spacing.two,
  },
  messageBubble: {
    maxWidth: '88%',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    paddingHorizontal: Spacing.two + 2,
    paddingVertical: Spacing.two,
    gap: 4,
  },
  replyBox: {
    gap: Spacing.two,
    marginTop: Spacing.one,
  },
  articleCard: {
    gap: Spacing.two,
  },
  articleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  sheetForm: {
    gap: Spacing.three,
    paddingHorizontal: 4,
    paddingBottom: Spacing.two,
  },
  kindGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
});
