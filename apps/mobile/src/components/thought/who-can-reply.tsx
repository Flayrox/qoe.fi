// =====================================================================
// 🗣️ WhoCanReply — Restriction de réponse alignée sur Go API
// =====================================================================
// Vocabulaire fermé serveur (`apps/api/internal/modules/posts/create.go`) :
//   'everyone' | 'subscribers' | 'following' | 'mentioned'
// Source unique partagée par `ComposeScreen`, `WhoCanReplyPicker` et
// `WhoCanReplyBadge`. Utilise `NativeDropdownMenu` (UIMenu iOS 26) pour
// ne jamais fermer le clavier lors de la rédaction.
// =====================================================================

import { AtSign, Crown, Globe, Users, type LucideIcon } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { NATIVE_RADII, NativeDropdownMenu, NativeText, useNativeTheme } from '@/components/ui';
import type { NativeMenuAction } from '@/components/ui/native-menu';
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

export const REPLY_RESTRICTION_SF_SYMBOLS: Record<ReplyRestriction, string> = {
  everyone: 'globe',
  subscribers: 'crown',
  following: 'person.2',
  mentioned: 'at',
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

/** Picker de restriction via menu natif ancré (ne ferme jamais le clavier). */
export function WhoCanReplyPicker({
  value,
  onChange,
}: {
  value: ReplyRestriction;
  onChange: (v: ReplyRestriction) => void;
}) {
  const { palette } = useNativeTheme();
  const ActiveIcon = REPLY_RESTRICTION_ICONS[value] ?? Globe;

  const actions: NativeMenuAction[] = REPLY_RESTRICTIONS.map((key) => ({
    id: key,
    title: getReplyRestrictionLabel(key),
    icon: REPLY_RESTRICTION_ICONS[key],
    sfSymbol: REPLY_RESTRICTION_SF_SYMBOLS[key],
    selected: key === value,
  }));

  return (
    <NativeDropdownMenu
      actions={actions}
      title={t('reply.who', 'Qui peut répondre ?')}
      onSelect={(id) => {
        if (isReplyRestriction(id)) {
          onChange(id);
        }
      }}
    >
      <View
        style={[
          styles.pickerBtn,
          {
            borderColor: value !== 'everyone' ? palette.primary : palette.border,
            backgroundColor: value !== 'everyone' ? palette.primarySoft : palette.surfaceElevated,
          },
        ]}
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
      </View>
    </NativeDropdownMenu>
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
