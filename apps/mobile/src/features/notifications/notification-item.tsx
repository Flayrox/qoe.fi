// =====================================================================
// 🔔 NotificationItem — Ligne d'activité façon Instagram (plein écran)
// =====================================================================
// - Gauche : `NativeAvatarStack layout="diagonal" size={48}` (préserve
//   les squircles média — aucun wrapper `borderRadius: 999`) + micro-badge
//   Lucide (`Heart`, `MessageCircle`, `Repeat2`, `UserPlus`, `Users`).
// - Centre : texte riche inline accordé (singulier / pluriel), extrait
//   citation grisé et `timeAgoCompact`.
// - Droite : miniature 44×44 (R=8) si média/article, OU pilule optimiste
//   `Suivre` / `Suivi` sur `FOLLOW`, OU action `Voir` sur `MEDIA_INVITE`,
//   + `NativeUnreadDot` si non lu.
// - Swipe gauche court → `Marquer lu` (`playHaptic('Selection')`).
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, type Href } from 'expo-router';
import {
  Bell,
  Check,
  FileText,
  Heart,
  MessageCircle,
  Repeat2,
  UserPlus,
  Users,
} from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';
import { getI18n } from '@qoe/i18n/core';
import { timeAgoCompact } from '@qoe/formatters';
import { userKeys, type AppNotification } from '@qoe/sdk/mobile';

import {
  NATIVE_RADII,
  NativeAvatarStack,
  NativeText,
  NativeUnreadDot,
  useNativeTheme,
  type NativeAvatarActionBadge,
} from '@/components/ui';
import { useAuth } from '@/features/auth/auth-provider';
import { useMe } from '@/hooks/use-me';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

import {
  formatNotificationCopy,
  resolveNotificationTarget,
  resolveNotificationThumbnailUrl,
} from './notification-groups';

function resolveActionBadge(type: string): NativeAvatarActionBadge {
  switch (type) {
    case 'LIKE':
      return { icon: Heart, tone: 'like', filled: true };
    case 'REPOST':
      return { icon: Repeat2, tone: 'repost' };
    case 'REPLY':
    case 'MENTION':
    case 'COMMENT':
      return { icon: MessageCircle, tone: 'reply' };
    case 'FOLLOW':
      return { icon: UserPlus, tone: 'follow' };
    case 'MEDIA_INVITE':
    case 'MEDIA_MEMBER_JOINED':
      return { icon: Users, tone: 'brand' };
    case 'MEDIA_ARTICLE_SUBMITTED':
    case 'MEDIA_ARTICLE_APPROVED':
    case 'MEDIA_ARTICLE_REJECTED':
    case 'MEDIA_ARTICLE_PUBLISHED':
      return { icon: FileText, tone: 'brand' };
    default:
      return { icon: Bell, tone: 'neutral' };
  }
}

function FollowInlinePill({ senderId, username }: { senderId: string; username: string }) {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const { session } = useAuth();
  const [busy, setBusy] = useState(false);
  const [followingOverride, setFollowingOverride] = useState<boolean | null>(null);

  const normalizedUsername = username.trim().replace(/^@/, '');
  const isOwn =
    Boolean(me?.id && senderId && me.id === senderId) ||
    Boolean(session?.user?.id && senderId && session.user.id === senderId) ||
    Boolean(me?.username && me.username.toLowerCase() === normalizedUsername.toLowerCase());

  const { data: profile } = useQuery({
    queryKey: userKeys.profile(normalizedUsername),
    queryFn: async () => {
      const res = await apiClient.getUserProfile(normalizedUsername);
      if (!res.ok) return null;
      return res.data;
    },
    enabled: Boolean(normalizedUsername) && !isOwn,
    staleTime: 60_000,
  });

  if (isOwn || !normalizedUsername) return null;

  const isFollowing = followingOverride ?? profile?.isFollowing ?? false;

  const handleToggle = async () => {
    if (busy) return;
    playHaptic('Medium');
    setBusy(true);
    const nextState = !isFollowing;
    setFollowingOverride(nextState);
    try {
      let publisherId = profile?.id;
      if (!publisherId) {
        const res = await apiClient.getUserProfile(normalizedUsername);
        if (!res.ok || !res.data?.id) {
          setFollowingOverride(null);
          return;
        }
        publisherId = res.data.id;
      }
      const toggleRes = await apiClient.toggleFollowUser(publisherId);
      if (toggleRes.ok) {
        setFollowingOverride(toggleRes.data.following);
        await queryClient.invalidateQueries({ queryKey: userKeys.profile(normalizedUsername) });
      } else {
        setFollowingOverride(null);
      }
    } catch {
      setFollowingOverride(null);
    } finally {
      setBusy(false);
    }
  };

  const label = isFollowing ? t('profile.following', 'Suivi') : t('profile.follow', 'Suivre');

  return (
    <Pressable
      onPress={() => void handleToggle()}
      disabled={busy}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: isFollowing, disabled: busy }}
      style={({ pressed }) => [
        styles.actionPill,
        {
          backgroundColor: isFollowing ? palette.surfaceElevated : palette.primary,
          borderColor: isFollowing ? palette.borderStrong : palette.primary,
          borderWidth: isFollowing ? StyleSheet.hairlineWidth : 0,
          opacity: busy ? 0.65 : pressed ? 0.8 : 1,
        },
      ]}
    >
      <NativeText
        variant="caption"
        color={isFollowing ? palette.text : palette.onPrimary}
        style={styles.actionPillLabel}
        numberOfLines={1}
      >
        {label}
      </NativeText>
    </Pressable>
  );
}

export interface NotificationItemProps {
  notification: AppNotification;
  onMarkRead?: (id: string) => void;
}

export function NotificationItem({ notification, onMarkRead }: NotificationItemProps) {
  const { palette } = useNativeTheme();
  const swipeRef = useRef<SwipeableMethods>(null);
  const unread = !notification.isRead;
  const locale = getI18n().locale || 'fr';

  const copy = formatNotificationCopy(notification, { locale });
  const badge = resolveActionBadge(notification.type);
  const senders = notification.senders ?? [];
  const primarySender = senders[0];
  const timestampLabel = timeAgoCompact(notification.createdAt, { locale });
  const thumbnailUrl = resolveNotificationThumbnailUrl(notification);
  const excerpt =
    notification.thought?.content?.trim() || notification.article?.title?.trim() || '';

  const triggerMarkRead = useCallback(() => {
    if (!unread || !onMarkRead) return;
    onMarkRead(notification.id);
  }, [unread, onMarkRead, notification.id]);

  const handleOpen = useCallback(() => {
    triggerMarkRead();
    const target = resolveNotificationTarget(notification);
    if (!target) return;
    router.push(target as Href);
  }, [triggerMarkRead, notification]);

  const handleSwipeMarkRead = useCallback(() => {
    playHaptic('Selection');
    swipeRef.current?.close();
    triggerMarkRead();
  }, [triggerMarkRead]);

  const renderRightActions = useCallback(() => {
    if (!unread) return null;
    return (
      <Pressable
        onPress={handleSwipeMarkRead}
        accessibilityRole="button"
        accessibilityLabel={t('notif.mark_read', 'Marquer lu')}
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
          {t('notif.mark_read_short', 'Lu')}
        </NativeText>
      </Pressable>
    );
  }, [unread, handleSwipeMarkRead, palette.primary, palette.onPrimary]);

  const showFollowPill =
    notification.type === 'FOLLOW' && Boolean(primarySender?.username) && senders.length === 1;
  const showMediaInviteCta = notification.type === 'MEDIA_INVITE';
  const showThumbnail = !showFollowPill && !showMediaInviteCta && Boolean(thumbnailUrl);
  const showArticleFallbackThumb =
    !showFollowPill &&
    !showMediaInviteCta &&
    !showThumbnail &&
    Boolean(notification.article?.title);

  const rowContent = (
    <Pressable
      onPress={handleOpen}
      accessibilityRole="button"
      accessibilityLabel={`${copy.full} · ${timestampLabel}`}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: pressed ? palette.surfaceElevated : palette.background,
        },
      ]}
    >
      {/* Gauche : Avatar(s) 48px avec squircle média préservé + actionBadge */}
      <View style={styles.avatarSlot}>
        {senders.length > 0 ? (
          <NativeAvatarStack
            users={senders.map((s) => ({
              id: s.id,
              name: s.name,
              username: s.username,
              logoUrl: s.logoUrl,
              type: s.type,
            }))}
            totalCount={notification.totalCount}
            layout="diagonal"
            size={48}
            cutoutColor={palette.background}
            actionBadge={badge}
          />
        ) : (
          <View
            style={[
              styles.fallbackIcon,
              { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
            ]}
          >
            <Bell size={20} color={palette.textSecondary} strokeWidth={1.9} />
          </View>
        )}
      </View>

      {/* Centre : Texte riche inline + extrait grisé + timestamp compact */}
      <View style={styles.body}>
        <NativeText variant="footnote" numberOfLines={3} style={styles.messageText}>
          <NativeText variant="footnoteStrong" color={palette.text}>
            {copy.actors}
          </NativeText>
          <NativeText variant="footnote" color={unread ? palette.text : palette.textSecondary}>
            {` ${copy.action}`}
          </NativeText>
          <NativeText variant="caption" color={palette.textTertiary}>
            {`\u00A0·\u00A0${timestampLabel}`}
          </NativeText>
        </NativeText>

        {excerpt ? (
          <NativeText variant="caption" tone="secondary" numberOfLines={2} style={styles.excerpt}>
            {excerpt}
          </NativeText>
        ) : null}
      </View>

      {/* Droite : Action contextuelle / Miniature 44×44 + point non-lu */}
      <View style={styles.trailing}>
        {showFollowPill && primarySender?.username ? (
          <FollowInlinePill senderId={primarySender.id} username={primarySender.username} />
        ) : showMediaInviteCta ? (
          <Pressable
            onPress={handleOpen}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={t('notif.view_invite', 'Voir')}
            style={({ pressed }) => [
              styles.actionPill,
              {
                backgroundColor: palette.surfaceElevated,
                borderColor: palette.borderStrong,
                borderWidth: StyleSheet.hairlineWidth,
                opacity: pressed ? 0.78 : 1,
              },
            ]}
          >
            <NativeText
              variant="caption"
              color={palette.text}
              style={styles.actionPillLabel}
              numberOfLines={1}
            >
              {t('notif.view_invite', 'Voir')}
            </NativeText>
          </Pressable>
        ) : showThumbnail && thumbnailUrl ? (
          <Image
            source={{ uri: thumbnailUrl }}
            recyclingKey={notification.id}
            style={[styles.thumbnail, { backgroundColor: palette.surfaceElevated }]}
            contentFit="cover"
            transition={150}
            accessibilityLabel={notification.article?.title ?? t('notif.media_preview', 'Aperçu')}
          />
        ) : showArticleFallbackThumb ? (
          <View
            style={[
              styles.thumbnail,
              styles.thumbnailFallback,
              {
                backgroundColor: palette.surfaceElevated,
                borderColor: palette.border,
              },
            ]}
          >
            <FileText size={18} color={palette.textSecondary} strokeWidth={1.85} />
          </View>
        ) : null}

        {unread ? <NativeUnreadDot size={8} /> : null}
      </View>
    </Pressable>
  );

  if (!unread) {
    return rowContent;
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
      {rowContent}
    </ReanimatedSwipeable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 72,
  },
  avatarSlot: {
    width: 48,
    height: 48,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  messageText: {
    lineHeight: 19,
  },
  excerpt: {
    lineHeight: 17,
  },
  trailing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  actionPill: {
    minHeight: 32,
    paddingHorizontal: 14,
    borderRadius: NATIVE_RADII.pill,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionPillLabel: {
    fontWeight: '600',
  },
  thumbnail: {
    width: 44,
    height: 44,
    borderRadius: 8,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  thumbnailFallback: {
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swipeAction: {
    width: 76,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
});
