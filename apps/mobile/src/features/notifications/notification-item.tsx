// =====================================================================
// 🔔 NotificationItem — Une notification groupée
// =====================================================================
// Pastille de type (famille Lucide unique) + avatars empilés des expéditeurs
// (badge vérifié unifié) + message + temps relatif. Tap → cible.
// =====================================================================

import { router } from 'expo-router';
import {
  Bell,
  Heart,
  MessageCircle,
  Repeat2,
  UserPlus,
  Users,
  type LucideIcon,
} from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { NativeAvatar, NativeText, NativeUnreadDot, useNativeTheme } from '@/components/ui';
import { TimeElapsed } from '@/components/thought/time-elapsed';
import { t } from '@/lib/i18n';
import type { AppNotification } from '@qoe/sdk/mobile';

const MAX_AUTHORS = 3;

const TYPE_ICONS: Record<string, LucideIcon> = {
  LIKE: Heart,
  REPLY: MessageCircle,
  MENTION: MessageCircle,
  COMMENT: MessageCircle,
  REPOST: Repeat2,
  FOLLOW: UserPlus,
  MEDIA_INVITE: Users,
  MEDIA_MEMBER_JOINED: Users,
};

function message(n: AppNotification): string {
  const names = n.senders.slice(0, MAX_AUTHORS).map((s) => s.name || s.username || '?');
  const joined = names.join(', ');
  const extra =
    n.senders.length > MAX_AUTHORS ? ` et ${n.senders.length - MAX_AUTHORS} autres` : '';
  const who = `${joined}${extra}`;
  switch (n.type) {
    case 'LIKE':
      return t('notif.like', `${who} ont aimé votre pensée`);
    case 'REPLY':
      return t('notif.reply', `${who} ont répondu à votre pensée`);
    case 'MENTION':
      return t('notif.mention', `${who} vous ont mentionné`);
    case 'REPOST':
      return t('notif.repost', `${who} ont repartagé votre pensée`);
    case 'FOLLOW':
      return t('notif.follow', `${who} vous suivent`);
    case 'COMMENT':
      return t('notif.comment', `${who} ont commenté votre article`);
    case 'MEDIA_INVITE':
      return t('notif.media_invite', `${who} vous invitent à rejoindre leur publication`);
    case 'MEDIA_MEMBER_JOINED':
      return t('notif.media_joined', `${who} ont rejoint votre publication`);
    default:
      return who;
  }
}

export function NotificationItem({ notification }: { notification: AppNotification }) {
  const { palette } = useNativeTheme();
  const Icon = TYPE_ICONS[notification.type] ?? Bell;
  const unread = !notification.isRead;

  const open = () => {
    if (notification.thoughtId) {
      router.push({ pathname: '/thought/[id]', params: { id: notification.thoughtId } });
    } else if (notification.article?.slug && notification.publisher?.id) {
      router.push({
        pathname: '/article/[slug]',
        params: { slug: notification.article.slug, publisherId: notification.publisher.id },
      });
    }
  };

  const senders = notification.senders.slice(0, MAX_AUTHORS);
  const label = message(notification);

  return (
    <Pressable
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: unread ? palette.primarySoft : pressed ? palette.scrim : 'transparent',
        },
      ]}
    >
      <View style={[styles.iconBubble, { backgroundColor: palette.primarySoft }]}>
        <Icon size={17} color={palette.primary} strokeWidth={2.1} />
      </View>

      <View style={styles.body}>
        <View style={styles.avatars}>
          {senders.map((sender, index) => (
            <View
              key={sender.id}
              style={[
                styles.avatarWrap,
                {
                  borderColor: palette.card,
                  marginLeft: index === 0 ? 0 : -10,
                  zIndex: MAX_AUTHORS - index,
                },
              ]}
            >
              <NativeAvatar
                user={{
                  id: sender.id,
                  name: sender.name,
                  username: sender.username,
                  logoUrl: sender.logoUrl,
                  type: sender.type,
                }}
                size="xs"
                sizeNumber={30}
                showCertified={sender.isCertified}
              />
            </View>
          ))}
        </View>
        <NativeText variant="footnote" numberOfLines={3}>
          {label}
        </NativeText>
        {notification.thought?.content ? (
          <NativeText variant="caption" tone="secondary" numberOfLines={2}>
            « {notification.thought.content.slice(0, 140)} »
          </NativeText>
        ) : null}
      </View>

      <View style={styles.right}>
        {unread ? <NativeUnreadDot size={8} /> : null}
        <TimeElapsed timestamp={notification.createdAt} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  iconBubble: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  body: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  avatars: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarWrap: {
    borderRadius: 999,
    borderWidth: 2,
    backgroundColor: 'transparent',
  },
  right: {
    alignItems: 'flex-end',
    gap: 6,
    paddingTop: 4,
    flexShrink: 0,
  },
});
