// =====================================================================
// 🗣️ WhoCanReply — Restriction de réponse alignée sur Go API
// =====================================================================
// Vocabulaire fermé serveur (`apps/api/internal/modules/posts/create.go`) :
//   'everyone' | 'subscribers' | 'following' | 'mentioned'
// Source unique partagée par `ComposeScreen`, `WhoCanReplyPicker` et
// `WhoCanReplyBadge`.
// =====================================================================

import { AtSign, Check, Crown, Globe, Users, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  NATIVE_RADII,
  NativeSheet,
  NativeText,
  useNativeTheme,
  type NativeSheetItem,
} from '@/components/ui';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

export type ReplyRestriction = 'everyone' | 'subscribers' | 'following' | 'mentioned';

export const REPLY_RESTRICTIONS: readonly ReplyRestriction[] = [
  'everyone',
  'subscribers',
  'following',
  'mentioned',
];

export const REPLY_RESTRICTION_ICONS: Record<ReplyRestriction, LucideIcon> = {
  everyone: Globe,
  subscribers: Crown,
  following: Users,
  mentioned: AtSign,
};

export function getReplyRestrictionLabel(restriction: ReplyRestriction): string {
  switch (restriction) {
    case 'subscribers':
      return t('reply.subscribers', 'Abonnés uniquement');
    case 'following':
      return t('reply.following', 'Personnes suivies uniquement');
    case 'mentioned':
      return t('reply.mentioned', 'Personnes mentionnées uniquement');
    default:
      return t('reply.everyone', 'Tout le monde peut répondre');
  }
}

export function getReplyRestrictionShortLabel(restriction: ReplyRestriction): string {
  switch (restriction) {
    case 'subscribers':
      return t('reply.subscribers_short', 'Abonnés');
    case 'following':
      return t('reply.following_short', 'Comptes suivis');
    case 'mentioned':
      return t('reply.mentioned_short', 'Mentions');
    default:
      return t('reply.everyone', 'Tout le monde peut répondre');
  }
}

export function isReplyRestriction(value: string): value is ReplyRestriction {
  return (
    value === 'everyone' ||
    value === 'subscribers' ||
    value === 'following' ||
    value === 'mentioned'
  );
}

/** Badge « restriction de réponse » affiché sous un post. */
export function WhoCanReplyBadge({ restriction }: { restriction: string }) {
  const { palette } = useNativeTheme();
  if (!restriction || restriction === 'everyone' || !isReplyRestriction(restriction)) return null;

  const Icon = REPLY_RESTRICTION_ICONS[restriction];

  return (
    <View style={styles.badgeRow}>
      <Icon size={12} color={palette.textSecondary} strokeWidth={1.9} />
      <NativeText variant="caption" tone="secondary">
        {getReplyRestrictionLabel(restriction)}
      </NativeText>
    </View>
  );
}

/** Picker de restriction pour le composer. */
export function WhoCanReplyPicker({
  value,
  onChange,
}: {
  value: ReplyRestriction;
  onChange: (v: ReplyRestriction) => void;
}) {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);

  const ActiveIcon = REPLY_RESTRICTION_ICONS[value] ?? Globe;

  const items: NativeSheetItem[] = REPLY_RESTRICTIONS.map((key) => {
    const Icon = REPLY_RESTRICTION_ICONS[key];
    const selected = key === value;
    return {
      key,
      label: getReplyRestrictionLabel(key),
      icon: <Icon size={18} color={selected ? palette.primary : palette.text} strokeWidth={1.9} />,
      right: selected ? <Check size={18} color={palette.primary} strokeWidth={2.2} /> : undefined,
      onPress: () => {
        playHaptic('Selection');
        onChange(key);
        setOpen(false);
      },
    };
  });

  return (
    <>
      <Pressable
        onPress={() => {
          playHaptic('Light');
          setOpen(true);
        }}
        style={[
          styles.pickerBtn,
          {
            borderColor: value !== 'everyone' ? palette.primary : palette.border,
            backgroundColor: value !== 'everyone' ? palette.primarySoft : palette.surfaceElevated,
          },
        ]}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={getReplyRestrictionLabel(value)}
      >
        <ActiveIcon
          size={14}
          color={value !== 'everyone' ? palette.primary : palette.textSecondary}
          strokeWidth={2}
        />
        <NativeText
          variant="caption"
          color={value !== 'everyone' ? palette.primary : palette.textSecondary}
          numberOfLines={1}
        >
          {getReplyRestrictionShortLabel(value)}
        </NativeText>
      </Pressable>

      <NativeSheet
        visible={open}
        title={t('reply.who', 'Qui peut répondre ?')}
        groups={[{ items }]}
        bottomInset={insets.bottom}
        cancelLabel={t('common.cancel', 'Annuler')}
        closeAccessibilityLabel={t('common.close', 'Fermer')}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingTop: 4,
  },
  pickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: NATIVE_RADII.pill,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
});
