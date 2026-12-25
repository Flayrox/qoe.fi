// =====================================================================
// 🔔 NotificationItem — Une notification groupée
// =====================================================================
// Colonne icône (type) + avatars des expéditeurs + message + temps relatif.
// Surligne les non-lues (fond primaire léger). Tap → ouvre la pensée/l'article.
// =====================================================================

import { router } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { StyleSheet, View } from 'react-native';

import { Avatar, NativeListRow, NativeUnreadDot, useNativeTheme } from '@/components/ui';
import { TimeElapsed } from '@/components/thought/time-elapsed';
import { t } from '@/lib/i18n';
import type { AppNotification } from '@qoe/sdk/mobile';

const MAX_AUTHORS = 3;

function typeIcon(type: AppNotification['type']): SymbolViewProps['name'] {
  switch (type) {
    case 'LIKE':
      return { ios: 'heart.fill', android: 'favorite', web: 'favorite' };
    case 'REPLY':
    case 'MENTION':
    case 'COMMENT':
      return { ios: 'bubble.left.fill', android: 'chat_bubble', web: 'chat_bubble' };
    case 'REPOST':
      return { ios: 'arrow.2.squarepath', android: 'repeat', web: 'repeat' };
    case 'FOLLOW':
      return { ios: 'person.badge.plus', android: 'person_add', web: 'person_add' };
    case 'MEDIA_INVITE':
    case 'MEDIA_MEMBER_JOINED':
      return { ios: 'person.2.fill', android: 'group', web: 'group' };
    default:
      return { ios: 'bell.fill', android: 'notifications', web: 'notifications' };
  }
}

function typeColor(
  type: AppNotification['type'],
  theme: ReturnType<typeof useNativeTheme>['palette']
): string {
  switch (type) {
    case 'LIKE':
      return theme.primary;
    case 'REPOST':
      return theme.success;
    case 'FOLLOW':
      return theme.primary;
    default:
      return theme.textSecondary;
  }
}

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
  const icon = typeIcon(notification.type);
  const color = typeColor(notification.type, palette);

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

  return (
    <View style={styles.row}>
      <NativeListRow
        onPress={open}
        showChevron={false}
        label={message(notification)}
        description={
          notification.thought?.content
            ? `« ${notification.thought.content.slice(0, 140)} »`
            : undefined
        }
        leading={
          <View style={styles.leading}>
            <View style={styles.iconCol}>
              <SymbolView name={icon} size={20} tintColor={color} weight="regular" />
            </View>
            <View style={styles.avatars}>
              {senders.map((sender, index) => (
                <View
                  key={sender.id}
                  style={[
                    styles.avatarWrap,
                    { borderColor: palette.card, marginLeft: index === 0 ? 0 : -10 },
                  ]}
                >
                  <Avatar
                    user={{
                      name: sender.name,
                      username: sender.username,
                      logoUrl: sender.logoUrl,
                    }}
                    size="sm"
                  />
                </View>
              ))}
            </View>
          </View>
        }
        right={
          <View style={styles.right}>
            {!notification.isRead ? <NativeUnreadDot style={styles.dot} /> : null}
            <View style={styles.timeWrap}>
              <TimeElapsed timestamp={notification.createdAt} />
            </View>
          </View>
        }
        style={!notification.isRead ? { backgroundColor: palette.scrim } : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    paddingVertical: 2,
  },
  leading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconCol: {
    width: 24,
    alignItems: 'center',
  },
  avatars: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarWrap: {
    borderRadius: 999,
    borderWidth: 2,
    overflow: 'hidden',
  },
  right: {
    alignItems: 'flex-end',
    gap: 6,
    paddingTop: 2,
  },
  dot: {
    marginRight: 2,
  },
  timeWrap: {
    alignItems: 'flex-end',
  },
});
