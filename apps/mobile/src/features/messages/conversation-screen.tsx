// =====================================================================
// 💬 ConversationScreen — Fil de messagerie directe (mobile)
// =====================================================================
// Liste inversée (nouveaux messages en bas), remontée par polling 4 s
// (tranche 1 — Realtime Supabase en tranche ultérieure), envoi optimiste,
// marquage lu à l'ouverture + à chaque nouveau message reçu.
// =====================================================================

import { useQueryClient } from '@tanstack/react-query';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  View,
  type ListRenderItemInfo,
} from 'react-native';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  Avatar,
  NativeEmptyState,
  NativeErrorState,
  NativeIconButton,
  NativeInlineMessage,
  NativeLoadingState,
  NativeScreen,
  NativeSpinner,
  NativeText,
  NativeTextField,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';
import type { Conversation, DirectMessage } from '@qoe/sdk/mobile';
import { conversationKeys } from '@qoe/sdk/mobile';

const POLL_MS = 4000;
const PAGE_SIZE = 50;

function nameOf(c: Conversation): string {
  return c.participant.name || c.participant.username || t('messages.user', 'Utilisateur');
}

function timeLabel(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

export function ConversationScreen({ conversationId }: { conversationId: string }) {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();

  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [conversationError, setConversationError] = useState(false);
  // Nouveau → ancien (liste inversée : index 0 = visuellement en bas).
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const pollTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const me = conversation;

  // ─── Chargement initial : détail + dernière page de messages ───────
  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    const load = async () => {
      const [convRes, msgsRes] = await Promise.all([
        apiClient.getConversation(conversationId),
        apiClient.getConversationMessages(conversationId, { limit: PAGE_SIZE }),
      ]);
      if (cancelled) return;
      if (convRes.ok) setConversation(convRes.data);
      if (convRes.ok || msgsRes.ok) {
        if (msgsRes.ok) {
          // La page arrive ascendante → on inverse pour la liste (nouveau en premier).
          setMessages([...msgsRes.data.messages].reverse());
          setHasMore(msgsRes.data.hasMore);
        }
      } else {
        setConversationError(true);
      }
      setLoading(false);
      // Marquage lu à l'ouverture.
      void apiClient.markConversationRead(conversationId);
      void queryClient.invalidateQueries({ queryKey: conversationKeys.all });
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [conversationId, queryClient]);

  // ─── Polling des nouveaux messages ──────────────────────────────────
  const poll = useCallback(async () => {
    const res = await apiClient.getConversationMessages(conversationId, { limit: PAGE_SIZE });
    if (!res.ok) return;
    setMessages((prev) => {
      const byId = new Map<string, DirectMessage>();
      for (const m of prev) byId.set(m.id, m);
      let added = false;
      for (const m of res.data.messages) {
        if (!byId.has(m.id)) {
          byId.set(m.id, m);
          added = true;
        }
      }
      if (!added) return prev;
      return [...byId.values()].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    });
    // Marquage lu tant que le fil est ouvert (upsert peu coûteux).
    void apiClient.markConversationRead(conversationId);
  }, [conversationId]);

  useEffect(() => {
    if (pollTimer.current) clearInterval(pollTimer.current);
    pollTimer.current = setInterval(() => void poll(), POLL_MS);
    return () => {
      if (pollTimer.current) clearInterval(pollTimer.current);
    };
  }, [poll]);

  // ─── Pagination arrière (charger les plus anciens) ──────────────────
  const loadOlder = useCallback(async () => {
    if (loadingOlder || !hasMore || messages.length === 0) return;
    const oldest = messages[messages.length - 1];
    setLoadingOlder(true);
    const res = await apiClient.getConversationMessages(conversationId, {
      before: oldest.createdAt,
      limit: PAGE_SIZE,
    });
    if (res.ok && res.data.messages.length > 0) {
      setHasMore(res.data.hasMore);
      setMessages((prev) => [...prev, ...[...res.data.messages].reverse()]);
    }
    setLoadingOlder(false);
  }, [conversationId, hasMore, loadingOlder, messages]);

  // ─── Envoi (optimiste) ──────────────────────────────────────────────
  const send = useCallback(async () => {
    const content = draft.trim();
    if (!content || sending) return;
    setSending(true);
    setSendError(null);
    const temp: DirectMessage = {
      id: `local-${Date.now()}`,
      senderId: '__me__',
      content,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [temp, ...prev]);
    setDraft('');
    const res = await apiClient.sendMessage(conversationId, content);
    if (res.ok) {
      setMessages((prev) => prev.map((m) => (m.id === temp.id ? res.data : m)));
      void queryClient.invalidateQueries({ queryKey: conversationKeys.all });
    } else {
      setMessages((prev) => prev.filter((m) => m.id !== temp.id));
      setDraft(content);
      setSendError(res.error);
    }
    setSending(false);
  }, [conversationId, draft, sending, queryClient]);

  const participant = me?.participant;

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: palette.background }]}>
        <CustomSubHeader title={t('messages.title', 'Messages')} />
        <NativeLoadingState
          label={t('common.loading', 'Chargement...')}
          style={{ paddingTop: 115 }}
        />
      </View>
    );
  }

  if (conversationError || !participant || !me) {
    return (
      <View style={[styles.container, { backgroundColor: palette.background }]}>
        <CustomSubHeader title={t('messages.title', 'Messages')} />
        <View style={styles.center}>
          <NativeErrorState
            message={t('messages.conversation_error', 'Conversation introuvable')}
            style={{ marginHorizontal: 0 }}
          />
        </View>
      </View>
    );
  }

  const isMine = (m: DirectMessage) => m.senderId !== participant.id || m.senderId === '__me__';

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      {/* ─── Header partagé flottant : retour + participant ─── */}
      <CustomSubHeader
        centerComponent={
          <View style={styles.headerCenter}>
            <Avatar
              user={{
                name: participant.name,
                username: participant.username,
                logoUrl: participant.logoUrl,
              }}
              size="xs"
              showCertified={participant.isCertified}
            />
            <View style={styles.headerText}>
              <NativeText variant="footnoteStrong" numberOfLines={1}>
                {nameOf(me)}
              </NativeText>
              {participant.username ? (
                <NativeText variant="micro" tone="secondary" numberOfLines={1}>
                  @{participant.username}
                </NativeText>
              ) : null}
            </View>
          </View>
        }
      />

      <NativeScreen edges={['bottom']} contentContainerStyle={styles.safe}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          keyboardVerticalOffset={0}
        >
          <View style={styles.flex}>
            <FlatList
              data={messages}
              inverted
              keyExtractor={(m) => m.id}
              renderItem={({ item: m }: ListRenderItemInfo<DirectMessage>) => {
                const mine = isMine(m);
                const pending = m.id.startsWith('local-');
                return (
                  <View style={styles.bubbleRow}>
                    <View
                      style={[
                        styles.bubble,
                        {
                          backgroundColor: mine ? palette.primary : palette.backgroundElement,
                          borderBottomLeftRadius: mine ? Spacing.two : 4,
                          borderBottomRightRadius: mine ? 4 : Spacing.two,
                        },
                      ]}
                    >
                      <NativeText
                        variant="footnote"
                        color={mine ? palette.onPrimary : palette.text}
                        style={styles.bubbleText}
                      >
                        {m.content}
                      </NativeText>
                      <View style={styles.bubbleMeta}>
                        <NativeText
                          variant="micro"
                          scale={false}
                          color={mine ? palette.onPrimary : palette.textSecondary}
                          style={[{ opacity: mine ? 0.75 : 1 }, styles.bubbleTime]}
                        >
                          {timeLabel(m.createdAt)}
                        </NativeText>
                        {pending ? (
                          <NativeSpinner
                            size="small"
                            color={mine ? palette.onPrimary : palette.textSecondary}
                          />
                        ) : mine ? (
                          <SymbolView
                            name={{ ios: 'checkmark', android: 'done', web: 'done' }}
                            size={10}
                            tintColor={palette.onPrimary}
                            weight="semibold"
                          />
                        ) : null}
                      </View>
                    </View>
                  </View>
                );
              }}
              onEndReached={() => void loadOlder()}
              onEndReachedThreshold={0.3}
              ListHeaderComponent={
                // En liste inversée, le « header » est visuellement en HAUT :
                // indicateur de chargement des messages plus anciens.
                loadingOlder ? <NativeLoadingState inline /> : null
              }
              ListEmptyComponent={
                <NativeEmptyState
                  compact
                  message={t('messages.thread_empty', 'Aucun message. Dites bonjour !')}
                />
              }
              contentContainerStyle={styles.listContent}
            />

            {sendError ? (
              <View style={styles.sendErrorWrap}>
                <NativeInlineMessage message={sendError} tone="danger" style={styles.sendError} />
              </View>
            ) : null}

            {/* ─── Composeur ─── */}
            <View style={[styles.composer, { borderTopColor: palette.border }]}>
              <NativeTextField
                value={draft}
                onChangeText={setDraft}
                placeholder={t('messages.composer', 'Écrire un message…')}
                accessibilityLabel={t('messages.composer', 'Écrire un message…')}
                multiline
                containerStyle={styles.composerField}
                inputStyle={styles.composerInput}
              />
              <NativeIconButton
                onPress={() => void send()}
                disabled={!draft.trim()}
                loading={sending}
                variant="primary"
                size="md"
                accessibilityLabel={t('messages.send', 'Envoyer')}
                icon={
                  <SymbolView
                    name={{ ios: 'arrow.up', android: 'send', web: 'send' }}
                    size={18}
                    tintColor={palette.onPrimary}
                    weight="bold"
                  />
                }
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </NativeScreen>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  safe: { flex: 1, paddingTop: 105 },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
    paddingTop: 115,
  },
  headerCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    maxWidth: 240,
  },
  headerText: {
    flexShrink: 1,
    minWidth: 0,
  },
  listContent: {
    flexGrow: 1,
    paddingVertical: Spacing.two,
  },
  bubbleRow: {
    flexDirection: 'row',
    paddingHorizontal: Spacing.three,
    paddingVertical: 3,
  },
  bubble: {
    maxWidth: '80%',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.three,
  },
  bubbleText: {
    lineHeight: 20,
  },
  bubbleMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    marginTop: 2,
  },
  bubbleTime: {
    lineHeight: 12,
  },
  sendErrorWrap: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.one,
  },
  sendError: {
    fontSize: 12,
    textAlign: 'center',
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  composerField: {
    flex: 1,
  },
  composerInput: {
    minHeight: 22,
    maxHeight: 100,
    paddingTop: 0,
    paddingBottom: 0,
  },
});
