// =====================================================================
// 💬 ConversationList — Liste des conversations directes (mobile)
// =====================================================================
// GET /v1/conversations via QoeApiClient, polling 8 s (tranche 1 : pas
// encore de Realtime). Tap → écran de fil /conversation/[id].
// Réutilisée : moitié basse du Centre d'Activité + onglet Messages.
// =====================================================================

import { useQuery } from '@tanstack/react-query';
import { FlashList } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';

import {
  Avatar,
  NativeBadge,
  NativeEmptyState,
  NativeErrorState,
  NativeListRow,
  NativeListSeparator,
  NativeLoadingState,
  NativeText,
} from '@/components/ui';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';
import type { Conversation } from '@qoe/sdk/mobile';
import { conversationKeys } from '@qoe/sdk/mobile';

const POLL_MS = 8000;

function nameOf(c: Conversation): string {
  return c.participant.name || c.participant.username || t('messages.user', 'Utilisateur');
}

function timeLabel(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) {
    return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) {
    return t('messages.yesterday', 'hier');
  }
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

export function ConversationRow({
  conversation,
  onPress,
}: {
  conversation: Conversation;
  onPress?: (conversation: Conversation) => void;
}) {
  const last = conversation.lastMessage;
  const mine = last && last.senderId !== conversation.participant.id;
  const lastContent = last ? last.content || t('messages.attachment_preview', 'Image') : '';
  const preview = last
    ? mine
      ? `${t('messages.you_prefix', 'Vous :')} ${lastContent}`
      : lastContent
    : t('messages.empty_thread', 'Nouvelle conversation');

  return (
    <NativeListRow
      label={nameOf(conversation)}
      description={preview}
      leading={
        <Avatar
          user={{
            name: conversation.participant.name,
            username: conversation.participant.username,
            logoUrl: conversation.participant.logoUrl,
          }}
          size="md"
          showCertified={conversation.participant.isCertified}
        />
      }
      showChevron={false}
      onPress={() => onPress?.(conversation)}
      right={
        <View style={styles.right}>
          {last ? (
            <NativeText variant="micro" tone="secondary">
              {timeLabel(last.createdAt)}
            </NativeText>
          ) : null}
          {conversation.unreadCount > 0 ? (
            <NativeBadge
              label={conversation.unreadCount > 99 ? '99+' : conversation.unreadCount}
              tone="brand"
              size="sm"
            />
          ) : null}
        </View>
      }
    />
  );
}

export function ConversationList({
  style,
  onSelect,
}: {
  style?: ViewStyle;
  onSelect?: (conversation: Conversation) => void;
}) {
  const router = useRouter();

  const { data, isPending, isError, refetch, isRefetching } = useQuery({
    queryKey: conversationKeys.list(),
    queryFn: async () => {
      const res = await apiClient.getConversations();
      if (!res.ok) throw new Error(res.error);
      return res.data.conversations;
    },
    refetchInterval: POLL_MS,
  });

  const conversations = useMemo(() => data ?? [], [data]);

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
      <View style={[styles.fill, style]}>
        <NativeLoadingState label={t('common.loading', 'Chargement...')} />
      </View>
    );
  }

  if (isError) {
    return (
      <View style={[styles.fill, style]}>
        <NativeErrorState
          message={t('messages.load_error', 'Impossible de charger les conversations')}
          onRetry={() => void refetch()}
          retryLabel={t('common.retry', 'Réessayer')}
        />
      </View>
    );
  }

  return (
    <FlashList
      style={style}
      data={conversations}
      keyExtractor={(c) => c.id}
      renderItem={({ item }) => <ConversationRow conversation={item} onPress={handleSelect} />}
      refreshing={isRefetching}
      onRefresh={() => void refetch()}
      ListEmptyComponent={
        <NativeEmptyState
          message={t('messages.empty', 'Aucune conversation. Envoyez un message depuis un profil.')}
        />
      }
      ItemSeparatorComponent={() => <NativeListSeparator inset={72} />}
      contentContainerStyle={styles.listContent}
    />
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  listContent: {
    flexGrow: 1,
    paddingVertical: 4,
  },
  right: {
    alignItems: 'flex-end',
    gap: 4,
  },
});
