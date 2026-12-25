// =====================================================================
// 💬 ConversationList — Liste plein écran des conversations directes
// =====================================================================
// - Lignes aérées 72px bord-à-bord hairline sur fond opaque OLED / clair.
// - Gauche : `NativeAvatar size="lg"` (48px).
// - Centre : `NativeUserHandle` + `timeAgoCompact` aligné à droite,
//   aperçu 1 ligne en gras si non-lu + `NativeUnreadDot` 8px vermillon.
// - Swipe gauche court → `Marquer lu` (`POST /v1/conversations/{id}/read`).
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FlashList } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import { Check, MessageCircle } from 'lucide-react-native';
import { useCallback, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';
import { getI18n } from '@qoe/i18n/core';
import { timeAgoCompact } from '@qoe/formatters';
import { conversationKeys, type Conversation } from '@qoe/sdk/mobile';

import {
  NativeAvatar,
  NativeEmptyState,
  NativeErrorState,
  NativeListSeparator,
  NativeLoadingState,
  NativeText,
  NativeUnreadDot,
  NativeUserHandle,
  useNativeTheme,
} from '@/components/ui';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

import { filterConversations } from './message-groups';

const POLL_MS = 8000;

export function ConversationRow({
  conversation,
  onPress,
  onMarkRead,
}: {
  conversation: Conversation;
  onPress?: (conversation: Conversation) => void;
  onMarkRead?: (conversationId: string) => void;
}) {
  const { palette } = useNativeTheme();
  const swipeRef = useRef<SwipeableMethods>(null);
  const locale = getI18n().locale || 'fr';

  const last = conversation.lastMessage;
  const mine = Boolean(last && last.senderId !== conversation.participant.id);
  const lastContent = last ? last.content || t('messages.attachment_preview', 'Image') : '';
  const preview = last
    ? mine
      ? `${t('messages.you_prefix', 'Vous :')} ${lastContent}`
      : lastContent
    : t('messages.empty_thread', 'Nouvelle conversation');
  const unread = conversation.unreadCount > 0;
  const timeText = last ? timeAgoCompact(last.createdAt, { locale }) : '';
  const participantLabel =
    conversation.participant.name ||
    conversation.participant.username ||
    t('messages.title', 'Messages');

  const handleSwipeMarkRead = useCallback(() => {
    playHaptic('Selection');
    swipeRef.current?.close();
    onMarkRead?.(conversation.id);
  }, [conversation.id, onMarkRead]);

  const renderRightActions = useCallback(() => {
    if (!unread) return null;
    return (
      <Pressable
        onPress={handleSwipeMarkRead}
        accessibilityRole="button"
        accessibilityLabel={t('messages.mark_read', 'Marquer lu')}
        style={({ pressed }) => [
          styles.swipeAction,
          {
            backgroundColor: palette.primary,
            opacity: pressed ? 0.85 : 1,
          },
        ]}
      >
        <Check size={18} color={palette.onPrimary} strokeWidth={2.4} />
        <NativeText variant="micro" color={palette.onPrimary} numberOfLines={1}>
          {t('messages.mark_read_short', 'Lu')}
        </NativeText>
      </Pressable>
    );
  }, [unread, handleSwipeMarkRead, palette.primary, palette.onPrimary]);

  const rowNode = (
    <Pressable
      onPress={() => onPress?.(conversation)}
      accessibilityRole="button"
      accessibilityLabel={
        unread
          ? t('messages.row_unread_a11y', '{name}, {count} non lus', {
              name: participantLabel,
              count: conversation.unreadCount,
            })
          : participantLabel
      }
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: pressed ? palette.surfaceElevated : palette.background,
        },
      ]}
    >
      <NativeAvatar
        user={{
          id: conversation.participant.id,
          name: conversation.participant.name,
          username: conversation.participant.username,
          logoUrl: conversation.participant.logoUrl,
        }}
        size="lg"
      />

      <View style={styles.body}>
        <View style={styles.topLine}>
          <NativeUserHandle
            user={{
              name: conversation.participant.name,
              username: conversation.participant.username,
              isCertified: conversation.participant.isCertified,
            }}
            size="sm"
            handle="inline"
            numberOfLines={1}
            style={styles.handleWrap}
          />
          {timeText ? (
            <NativeText
              variant="caption"
              color={unread ? palette.primary : palette.textTertiary}
              style={styles.timeText}
              scale={false}
            >
              {timeText}
            </NativeText>
          ) : null}
        </View>

        <View style={styles.bottomLine}>
          <NativeText
            variant="footnote"
            color={unread ? palette.text : palette.textSecondary}
            numberOfLines={1}
            style={[styles.preview, unread ? styles.unreadPreview : null]}
          >
            {preview}
          </NativeText>
          {unread ? <NativeUnreadDot size={8} /> : null}
        </View>
      </View>
    </Pressable>
  );

  if (!unread || !onMarkRead) {
    return rowNode;
  }

  return (
    <ReanimatedSwipeable
      ref={swipeRef}
      overshootRight={false}
      rightThreshold={44}
      dragOffsetFromRightEdge={16}
      renderRightActions={renderRightActions}
      onSwipeableOpen={(direction) => {
        if (direction === 'right') {
          handleSwipeMarkRead();
        }
      }}
    >
      {rowNode}
    </ReanimatedSwipeable>
  );
}

export function ConversationList({
  style,
  contentContainerStyle,
  searchQuery = '',
  onSelect,
}: {
  style?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
  searchQuery?: string;
  onSelect?: (conversation: Conversation) => void;
}) {
  const { palette } = useNativeTheme();
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data, isPending, isError, refetch, isRefetching } = useQuery({
    queryKey: conversationKeys.list(),
    queryFn: async () => {
      const res = await apiClient.getConversations();
      if (!res.ok) throw new Error(res.error);
      return res.data.conversations;
    },
    refetchInterval: POLL_MS,
  });

  const conversations = useMemo(
    () => filterConversations(data ?? [], searchQuery),
    [data, searchQuery]
  );

  const handleMarkRead = useCallback(
    async (conversationId: string) => {
      const previous = queryClient.getQueryData<Conversation[]>(conversationKeys.list());
      queryClient.setQueryData<Conversation[]>(conversationKeys.list(), (old) =>
        old
          ? old.map((conv) => (conv.id === conversationId ? { ...conv, unreadCount: 0 } : conv))
          : old
      );
      try {
        const res = await apiClient.markConversationRead(conversationId);
        if (!res.ok) {
          queryClient.setQueryData(conversationKeys.list(), previous);
          return;
        }
        void queryClient.invalidateQueries({ queryKey: conversationKeys.unreadCount() });
      } catch {
        queryClient.setQueryData(conversationKeys.list(), previous);
      }
    },
    [queryClient]
  );

  const handleSelect = useCallback(
    (conversation: Conversation) => {
      if (onSelect) {
        onSelect(conversation);
        return;
      }
      router.push({
        pathname: '/conversation/[id]',
        params: { id: conversation.id },
      });
    },
    [router, onSelect]
  );

  if (isPending) {
    return (
      <View style={[styles.fill, { backgroundColor: palette.background }, style]}>
        <NativeLoadingState label={t('common.loading', 'Chargement...')} />
      </View>
    );
  }

  if (isError) {
    return (
      <View style={[styles.fill, { backgroundColor: palette.background }, style]}>
        <NativeErrorState
          message={t('messages.load_error', 'Impossible de charger les conversations')}
          onRetry={() => void refetch()}
          retryLabel={t('common.retry', 'Réessayer')}
        />
      </View>
    );
  }

  const hasQuery = searchQuery.trim().length > 0;

  return (
    <View style={[styles.fill, { backgroundColor: palette.background }, style]}>
      <FlashList<Conversation>
        style={styles.fill}
        data={conversations}
        keyExtractor={(c) => c.id}
        renderItem={({ item }) => (
          <ConversationRow
            conversation={item}
            onPress={handleSelect}
            onMarkRead={(id) => void handleMarkRead(id)}
          />
        )}
        refreshing={isRefetching}
        onRefresh={() => void refetch()}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <NativeEmptyState
            icon={<MessageCircle size={32} color={palette.textSecondary} strokeWidth={1.75} />}
            message={
              hasQuery
                ? t('messages.search_empty', 'Aucune conversation ne correspond à votre recherche.')
                : t('messages.empty', 'Aucune conversation. Envoyez un message depuis un profil.')
            }
          />
        }
        ItemSeparatorComponent={() => <NativeListSeparator inset={76} />}
        contentContainerStyle={[styles.listContent, contentContainerStyle]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  listContent: {
    flexGrow: 1,
    paddingBottom: 96,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    minHeight: 72,
    paddingVertical: 12,
  },
  body: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  topLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  handleWrap: {
    flex: 1,
    minWidth: 0,
  },
  timeText: {
    flexShrink: 0,
  },
  bottomLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  preview: {
    flex: 1,
    minWidth: 0,
  },
  unreadPreview: {
    fontWeight: '600',
  },
  swipeAction: {
    width: 76,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
});
