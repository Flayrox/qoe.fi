// =====================================================================
// 💬 ConversationScreen — Fil de messagerie directe (fixes P0 + 120Hz)
// =====================================================================
// - Fix P0 alignement : `justifyContent: mine ? 'flex-end' : 'flex-start'`.
// - Fix P0 pagination : `loadingOlder` dans `ListFooterComponent` (haut
//   de la `FlatList inverted`).
// - Bulles groupées (< 3 min même auteur → écart 2px, coins 18px / 5px)
//   + séparateurs de date centrés (`Aujourd'hui`, `Hier`, date localisée).
// - Clavier 120Hz : `NativeKeyboardStickyView` + `keyboardDismissMode="interactive"`.
// - Barre de saisie verre (`NativeGlassSurface tier="chrome"`), bouton
//   image + bouton `Send` avec scale-pop élastique quand non-vide.
// - Tap image → `Lightbox`, long-press bulle → `NativeContextMenu`
//   (`Copier` + `Signaler`, zéro bouton fantôme).
// =====================================================================

import { useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { Check, Copy, Flag, ImagePlus, Send, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View, type ListRenderItemInfo } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getI18n } from '@qoe/i18n/core';
import { conversationKeys, type Conversation, type DirectMessage } from '@qoe/sdk/mobile';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import { LightboxHost, useLightbox } from '@/components/lightbox/lightbox';
import {
  NATIVE_RADII,
  NativeAvatar,
  NativeContextMenu,
  NativeEmptyState,
  NativeErrorState,
  NativeGlassSurface,
  NativeIconButton,
  NativeInlineMessage,
  NativeKeyboardStickyView,
  NativeLoadingState,
  NativeSpinner,
  NativeText,
  NativeTextField,
  NativeUserHandle,
  ReportSheet,
  Toast,
  useNativeTheme,
  type NativeMenuAction,
} from '@/components/ui';
import { useReduceMotion } from '@/hooks/use-user-settings';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { SPRING_ELASTIC } from '@/lib/motion';
import { uploadImage } from '@/lib/upload';

import {
  formatMessageClock,
  formatMessageDateSeparator,
  resolveBubbleMeta,
} from './message-groups';

const POLL_MS = 4000;
const PAGE_SIZE = 50;

export function ConversationScreen({ conversationId }: { conversationId: string }) {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const queryClient = useQueryClient();
  const reduceMotion = useReduceMotion();
  const lightbox = useLightbox();
  const locale = getI18n().locale || 'fr';

  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [conversationError, setConversationError] = useState(false);
  // Nouveau → ancien (liste inversée : index 0 = visuellement en bas).
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [draft, setDraft] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [reportTargetId, setReportTargetId] = useState<string | null>(null);

  const pollTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const canSend = Boolean((draft.trim() || attachmentUrl) && !uploadingImage && !sending);

  // Micro-animation scale-pop du bouton Envoi quand le brouillon devient non-vide.
  const sendScale = useSharedValue(canSend ? 1 : 0.88);
  useEffect(() => {
    const target = canSend ? 1 : 0.88;
    sendScale.value = reduceMotion ? target : withSpring(target, SPRING_ELASTIC);
  }, [canSend, reduceMotion, sendScale]);

  const sendButtonAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: sendScale.value }],
  }));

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

  // ─── Pièce jointe (image) ────────────────────────────────────────────
  const pickAttachment = useCallback(async () => {
    if (uploadingImage) return;
    playHaptic('Light');
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    setUploadingImage(true);
    setSendError(null);
    try {
      const url = await uploadImage(
        {
          uri: asset.uri,
          mimeType: asset.mimeType,
          fileSize: asset.fileSize,
          width: asset.width,
          height: asset.height,
        },
        'messages'
      );
      setAttachmentUrl(url);
    } catch (err) {
      Toast.show(
        err instanceof Error
          ? err.message
          : t('messages.image_upload_error', 'Envoi de l’image impossible'),
        'error'
      );
    } finally {
      setUploadingImage(false);
    }
  }, [uploadingImage]);

  // ─── Envoi (optimiste) ──────────────────────────────────────────────
  const send = useCallback(async () => {
    const content = draft.trim();
    const attachment = attachmentUrl;
    if ((!content && !attachment) || sending || uploadingImage) return;
    playHaptic('Light');
    setSending(true);
    setSendError(null);
    const temp: DirectMessage = {
      id: `local-${Date.now()}`,
      senderId: '__me__',
      content,
      attachmentUrl: attachment,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [temp, ...prev]);
    setDraft('');
    setAttachmentUrl(null);
    const res = await apiClient.sendMessage(conversationId, content, attachment ?? undefined);
    if (res.ok) {
      setMessages((prev) => prev.map((m) => (m.id === temp.id ? res.data : m)));
      void queryClient.invalidateQueries({ queryKey: conversationKeys.all });
    } else {
      setMessages((prev) => prev.filter((m) => m.id !== temp.id));
      setDraft(content);
      setAttachmentUrl(attachment);
      setSendError(res.error);
    }
    setSending(false);
  }, [conversationId, draft, attachmentUrl, sending, uploadingImage, queryClient]);

  const participant = me?.participant;
  const headerTopPadding = insets.top + 56;

  const isMine = useCallback(
    (m: DirectMessage) =>
      m.senderId === '__me__' || (participant ? m.senderId !== participant.id : false),
    [participant]
  );

  const handleCopyMessage = useCallback(async (content: string) => {
    try {
      await Clipboard.setStringAsync(content);
      playHaptic('Success');
      Toast.show(t('messages.copied', 'Message copié'), 'success');
    } catch {
      Toast.show(t('messages.copy_error', 'Copie impossible'), 'error');
    }
  }, []);

  const todayLabel = useMemo(() => t('messages.today', 'Aujourd’hui'), []);
  const yesterdayLabel = useMemo(() => t('messages.yesterday_cap', 'Hier'), []);

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: palette.background }]}>
        <CustomSubHeader title={t('messages.title', 'Messages')} />
        <NativeLoadingState
          label={t('common.loading', 'Chargement...')}
          style={{ paddingTop: headerTopPadding + 16 }}
        />
      </View>
    );
  }

  if (conversationError || !participant || !me) {
    return (
      <View style={[styles.container, { backgroundColor: palette.background }]}>
        <CustomSubHeader title={t('messages.title', 'Messages')} />
        <View style={[styles.center, { paddingTop: headerTopPadding + 16 }]}>
          <NativeErrorState
            message={t('messages.conversation_error', 'Conversation introuvable')}
            style={styles.noHorizontalMargin}
          />
        </View>
      </View>
    );
  }

  const openParticipantProfile = () => {
    if (!participant.username) return;
    router.push({ pathname: '/user/[username]', params: { username: participant.username } });
  };

  const renderMessageItem = ({ item: m, index }: ListRenderItemInfo<DirectMessage>) => {
    const mine = isMine(m);
    const pending = m.id.startsWith('local-');
    const meta = resolveBubbleMeta(messages, index, isMine);
    const dateLabel = meta.showDateSeparator
      ? formatMessageDateSeparator(m.createdAt, {
          locale,
          todayLabel,
          yesterdayLabel,
        })
      : '';

    const menuActions: NativeMenuAction[] = [];
    if (m.content.trim()) {
      menuActions.push({
        id: 'copy',
        title: t('common.copy', 'Copier'),
        icon: Copy,
        sfSymbol: 'doc.on.doc',
      });
    }
    if (!mine) {
      menuActions.push({
        id: 'report',
        title: t('common.report', 'Signaler'),
        icon: Flag,
        sfSymbol: 'flag',
        destructive: true,
      });
    }

    const handleMenuSelect = (actionId: string) => {
      if (actionId === 'copy') {
        void handleCopyMessage(m.content);
      } else if (actionId === 'report') {
        setReportTargetId(participant.id);
      }
    };

    const bubbleNode = (
      <View
        style={[
          styles.bubble,
          meta.radii,
          {
            backgroundColor: mine ? palette.primary : palette.surfaceElevated,
            borderColor: mine ? 'transparent' : palette.border,
            borderWidth: mine ? 0 : StyleSheet.hairlineWidth,
          },
        ]}
      >
        {m.attachmentUrl ? (
          <Pressable
            onPress={() => {
              playHaptic('Light');
              lightbox.open(m.attachmentUrl!, t('messages.attachment_image', 'Image jointe'));
            }}
            accessibilityRole="button"
            accessibilityLabel={t('messages.open_image', 'Agrandir l’image')}
          >
            <Image
              source={{ uri: m.attachmentUrl }}
              style={[styles.attachmentImage, { backgroundColor: palette.scrim }]}
              contentFit="cover"
              transition={150}
              accessibilityLabel={t('messages.attachment_image', 'Image jointe')}
            />
          </Pressable>
        ) : null}

        {m.content ? (
          <NativeText
            variant="postBody"
            color={mine ? palette.onPrimary : palette.text}
            style={[styles.bubbleText, m.attachmentUrl ? styles.bubbleTextBelow : null]}
          >
            {m.content}
          </NativeText>
        ) : null}

        <View style={styles.bubbleMeta}>
          <NativeText
            variant="micro"
            scale={false}
            color={mine ? palette.onPrimary : palette.textTertiary}
            style={[styles.bubbleTime, mine ? styles.mineTimeOpacity : null]}
          >
            {formatMessageClock(m.createdAt, locale)}
          </NativeText>
          {pending ? (
            <NativeSpinner size="small" color={mine ? palette.onPrimary : palette.textSecondary} />
          ) : mine ? (
            <Check size={11} color={palette.onPrimary} strokeWidth={2.5} />
          ) : null}
        </View>
      </View>
    );

    return (
      <View>
        {dateLabel ? (
          <View style={styles.dateSeparatorWrap}>
            <View style={[styles.datePill, { backgroundColor: palette.surfaceElevated }]}>
              <NativeText variant="micro" tone="secondary" scale={false}>
                {dateLabel}
              </NativeText>
            </View>
          </View>
        ) : null}

        {/* Fix P0 alignement : les bulles envoyées s'alignent à DROITE */}
        <View
          style={[
            styles.bubbleRow,
            {
              justifyContent: mine ? 'flex-end' : 'flex-start',
              marginTop: meta.gapTop,
            },
          ]}
        >
          {menuActions.length > 0 ? (
            <NativeContextMenu
              actions={menuActions}
              onSelect={handleMenuSelect}
              style={styles.bubbleMaxWidth}
            >
              {bubbleNode}
            </NativeContextMenu>
          ) : (
            <View style={styles.bubbleMaxWidth}>{bubbleNode}</View>
          )}
        </View>
      </View>
    );
  };

  const keyboardOpenedOffset = Math.max(insets.bottom - 10, 0);

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      {/* ─── Liste inversée + barre clavier sticky 120Hz (verre liquide) ─── */}
      <NativeKeyboardStickyView
        offset={{ closed: 0, opened: keyboardOpenedOffset }}
        style={styles.flex}
      >
        <FlatList<DirectMessage>
          style={styles.flex}
          data={messages}
          inverted
          keyExtractor={(m) => m.id}
          renderItem={renderMessageItem}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          onEndReached={() => void loadOlder()}
          onEndReachedThreshold={0.3}
          // Fix P0 spinner inversé : dans une FlatList `inverted`,
          // `ListFooterComponent` s'affiche visuellement EN HAUT (messages anciens).
          ListFooterComponent={
            loadingOlder ? (
              <View style={styles.loadingOlderWrap}>
                <NativeLoadingState inline />
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            <NativeEmptyState
              compact
              message={t('messages.thread_empty', 'Aucun message. Dites bonjour !')}
            />
          }
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: headerTopPadding + 12, paddingTop: 12 },
          ]}
        />

        <View
          style={[
            styles.stickyFooter,
            {
              paddingBottom: Math.max(insets.bottom, 10),
            },
          ]}
        >
          {sendError ? (
            <View style={styles.sendErrorWrap}>
              <NativeInlineMessage message={sendError} tone="danger" style={styles.sendError} />
            </View>
          ) : null}

          {attachmentUrl || uploadingImage ? (
            <View
              style={[
                styles.attachmentPreviewRow,
                { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
              ]}
            >
              {attachmentUrl ? (
                <Image
                  source={{ uri: attachmentUrl }}
                  style={[styles.attachmentPreview, { backgroundColor: palette.scrim }]}
                  contentFit="cover"
                  accessibilityLabel={t('messages.attachment_preview', 'Aperçu de l’image jointe')}
                />
              ) : (
                <NativeSpinner size="small" />
              )}
              <NativeText variant="footnote" tone="secondary" style={styles.attachmentPreviewText}>
                {uploadingImage
                  ? t('messages.attachment_uploading', 'Envoi de l’image…')
                  : t('messages.attachment_ready', 'Image prête à envoyer')}
              </NativeText>
              {attachmentUrl ? (
                <NativeIconButton
                  onPress={() => setAttachmentUrl(null)}
                  variant="plain"
                  size="sm"
                  accessibilityLabel={t('messages.attachment_remove', 'Retirer l’image')}
                  icon={<X size={16} color={palette.textSecondary} strokeWidth={2.2} />}
                />
              ) : null}
            </View>
          ) : null}

          <NativeGlassSurface
            tier="chrome"
            borderRadius={NATIVE_RADII.xl}
            style={styles.composerBar}
          >
            <Pressable
              onPress={() => void pickAttachment()}
              disabled={uploadingImage || sending}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={t('messages.attach_image', 'Joindre une image')}
              style={({ pressed }) => [
                styles.composerIconBtn,
                { opacity: uploadingImage || sending ? 0.45 : pressed ? 0.65 : 1 },
              ]}
            >
              {uploadingImage ? (
                <NativeSpinner size="small" color={palette.textSecondary} />
              ) : (
                <ImagePlus size={20} color={palette.textSecondary} strokeWidth={1.9} />
              )}
            </Pressable>

            <NativeTextField
              value={draft}
              onChangeText={setDraft}
              placeholder={t('messages.composer', 'Écrire un message…')}
              accessibilityLabel={t('messages.composer', 'Écrire un message…')}
              multiline
              containerStyle={styles.composerFieldContainer}
              inputStyle={styles.composerInput}
            />

            <Animated.View style={sendButtonAnimStyle}>
              <Pressable
                onPress={() => void send()}
                disabled={!canSend}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={t('messages.send', 'Envoyer')}
                accessibilityState={{ disabled: !canSend }}
                style={({ pressed }) => [
                  styles.sendBtn,
                  {
                    backgroundColor: canSend ? palette.primary : palette.surfaceSelected,
                    opacity: pressed && canSend ? 0.85 : 1,
                  },
                ]}
              >
                {sending ? (
                  <NativeSpinner size="small" color={palette.onPrimary} />
                ) : (
                  <Send
                    size={16}
                    color={canSend ? palette.onPrimary : palette.textTertiary}
                    strokeWidth={2.2}
                  />
                )}
              </Pressable>
            </Animated.View>
          </NativeGlassSurface>
        </View>
      </NativeKeyboardStickyView>

      {/* ─── Header flottant épinglé : retour + participant cliquable ─── */}
      <CustomSubHeader
        centerComponent={
          <Pressable
            onPress={openParticipantProfile}
            disabled={!participant.username}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={
              participant.name || participant.username || t('messages.title', 'Messages')
            }
            style={({ pressed }) => [styles.headerCenter, pressed ? { opacity: 0.7 } : null]}
          >
            <NativeAvatar
              user={{
                id: participant.id,
                name: participant.name,
                username: participant.username,
                logoUrl: participant.logoUrl,
              }}
              size="sm"
            />
            <NativeUserHandle
              user={{
                name: participant.name,
                username: participant.username,
                isCertified: participant.isCertified,
              }}
              size="xs"
              handle="below"
              numberOfLines={1}
              style={styles.headerText}
            />
          </Pressable>
        }
      />

      <LightboxHost state={lightbox.props} onClose={lightbox.close} />

      <ReportSheet
        visible={Boolean(reportTargetId)}
        targetId={reportTargetId ?? ''}
        targetType="user"
        onClose={() => setReportTargetId(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  noHorizontalMargin: {
    marginHorizontal: 0,
  },
  headerCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    maxWidth: 240,
  },
  headerText: {
    flexShrink: 1,
    minWidth: 0,
  },
  listContent: {
    flexGrow: 1,
    paddingHorizontal: 12,
  },
  loadingOlderWrap: {
    paddingVertical: 12,
  },
  dateSeparatorWrap: {
    alignItems: 'center',
    marginTop: 14,
    marginBottom: 6,
  },
  datePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: NATIVE_RADII.pill,
    borderCurve: 'continuous',
  },
  bubbleRow: {
    flexDirection: 'row',
    width: '100%',
  },
  bubbleMaxWidth: {
    maxWidth: '80%',
  },
  bubble: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderCurve: 'continuous',
  },
  bubbleText: {
    lineHeight: 20,
  },
  bubbleTextBelow: {
    marginTop: 6,
  },
  attachmentImage: {
    width: 210,
    height: 158,
    borderRadius: 12,
    borderCurve: 'continuous',
  },
  bubbleMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    marginTop: 3,
  },
  bubbleTime: {
    lineHeight: 12,
  },
  mineTimeOpacity: {
    opacity: 0.78,
  },
  stickyFooter: {
    paddingHorizontal: 12,
    paddingTop: 6,
    gap: 8,
  },
  sendErrorWrap: {
    paddingHorizontal: 4,
  },
  sendError: {
    textAlign: 'center',
  },
  attachmentPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  attachmentPreview: {
    width: 44,
    height: 44,
    borderRadius: 8,
    borderCurve: 'continuous',
  },
  attachmentPreviewText: {
    flex: 1,
  },
  composerBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    minHeight: 48,
  },
  composerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  composerFieldContainer: {
    flex: 1,
    minWidth: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    paddingHorizontal: 4,
    paddingVertical: 0,
  },
  composerInput: {
    minHeight: 24,
    maxHeight: 104,
    paddingTop: 6,
    paddingBottom: 6,
  },
  sendBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
});
