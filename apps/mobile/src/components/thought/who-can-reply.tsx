// =====================================================================
// 🗣️ WhoCanReply — Restriction de réponse (100 % Lucide, NativeSheet)
// =====================================================================

import { AtSign, Ban, Check, Globe, MessageCircle, Users, type LucideIcon } from 'lucide-react-native';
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

export type ReplyRestriction = 'everyone' | 'followed' | 'mentioned' | 'nobody';

const LABELS: Record<ReplyRestriction, string> = {
  everyone: t('reply.everyone', 'Tout le monde peut répondre'),
  followed: t('reply.followed', 'Les comptes que je suis peuvent répondre'),
  mentioned: t('reply.mentioned', 'Seuls les comptes mentionnés peuvent répondre'),
  nobody: t('reply.nobody', 'Personne ne peut répondre'),
};

const ICONS: Record<ReplyRestriction, LucideIcon> = {
  everyone: Globe,
  followed: Users,
  mentioned: AtSign,
  nobody: Ban,
};

/** Badge « restriction de réponse » affiché sous un post. */
export function WhoCanReplyBadge({ restriction }: { restriction: string }) {
  const { palette } = useNativeTheme();
  if (!restriction || restriction === 'everyone') return null;

  return (
    <View style={styles.badgeRow}>
      <MessageCircle size={12} color={palette.textSecondary} strokeWidth={1.9} />
      <NativeText variant="caption" tone="secondary">
        {LABELS[restriction as ReplyRestriction] ?? LABELS.everyone}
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

  const ActiveIcon = ICONS[value] ?? Globe;

  const items: NativeSheetItem[] = (Object.keys(LABELS) as ReplyRestriction[]).map((key) => {
    const Icon = ICONS[key];
    const selected = key === value;
    return {
      key,
      label: LABELS[key],
      icon: (
        <Icon size={18} color={selected ? palette.primary : palette.text} strokeWidth={1.9} />
      ),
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
            borderColor: palette.border,
            backgroundColor: palette.surfaceElevated,
          },
        ]}
        hitSlop={8}
        accessibilityRole="button"
      >
        <ActiveIcon size={15} color={palette.primary} strokeWidth={2} />
        <NativeText variant="caption" tone="brand" numberOfLines={1}>
          {LABELS[value]}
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
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: NATIVE_RADII.pill,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
});
