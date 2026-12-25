// =====================================================================
// ⋯ ProfileMenu — Menu d'actions d'un profil
// =====================================================================
// Copier le lien, ouvrir, masquer/bloquer (API réelle) et signaler
// (formulaire motivé). Plus aucune action factice.
// =====================================================================

import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { SymbolView } from 'expo-symbols';

import { ActionSheet } from '@/components/ui/action-sheet';
import { ReportSheet } from '@/components/ui/report-sheet';
import { Toast } from '@/components/ui/toast';
import { useTheme } from '@/hooks/use-theme';
import { apiClient } from '@/lib/api';
import { copyText } from '@/lib/clipboard';
import { t } from '@/lib/i18n';

export function ProfileMenuButton({
  username,
  isOwn,
  targetUserId,
  customButton,
}: {
  username: string;
  isOwn?: boolean;
  /** User.id du profil cible (masquer/bloquer/signaler). */
  targetUserId?: string | null;
  customButton?: (props: { onPress: () => void }) => React.ReactNode;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const url = `https://qoe.fi/@${username}`;

  const onCopy = async () => {
    setOpen(false);
    await copyText(url);
    Toast.show(t('profile.link_copied', 'Lien du profil copié'), 'success');
  };

  const onOpen = () => {
    setOpen(false);
    void WebBrowser.openBrowserAsync(url);
  };

  const onMute = async () => {
    setOpen(false);
    if (!targetUserId || busy) return;
    setBusy(true);
    const res = await apiClient.toggleMuteUser(targetUserId);
    setBusy(false);
    Toast.show(
      res.ok
        ? res.data.muted
          ? t('profile.muted', 'Compte masqué')
          : t('profile.unmuted', 'Compte démasqué')
        : res.error,
      res.ok ? 'success' : 'error'
    );
  };

  const onBlock = async () => {
    setOpen(false);
    if (!targetUserId || busy) return;
    setBusy(true);
    const res = await apiClient.toggleBlockUser(targetUserId);
    setBusy(false);
    Toast.show(
      res.ok
        ? res.data.blocked
          ? t('profile.blocked', 'Compte bloqué')
          : t('profile.unblocked', 'Compte débloqué')
        : res.error,
      res.ok ? 'success' : 'error'
    );
  };

  const onReport = () => {
    setOpen(false);
    if (!targetUserId) {
      Toast.show(t('profile.report_unavailable', 'Signalement indisponible pour ce profil'));
      return;
    }
    setReportOpen(true);
  };

  const baseItems = [
    {
      key: 'copy',
      label: t('profile.copy_link', 'Copier le lien'),
      icon: { ios: 'link', android: 'link', web: 'link' } as const,
      onPress: () => void onCopy(),
    },
    {
      key: 'open',
      label: t('profile.open', 'Ouvrir le profil'),
      icon: { ios: 'safari', android: 'public', web: 'public' } as const,
      onPress: onOpen,
    },
  ];

  const items = isOwn
    ? baseItems
    : [
        ...baseItems,
        {
          key: 'mute',
          label: t('profile.mute', 'Masquer ce compte'),
          icon: { ios: 'speaker.slash', android: 'volume_off', web: 'volume_off' } as const,
          onPress: () => void onMute(),
          disabled: busy || !targetUserId,
        },
        {
          key: 'block',
          label: t('profile.block', 'Bloquer ce compte'),
          icon: { ios: 'person.crop.circle.badge.xmark', android: 'block', web: 'block' } as const,
          destructive: true,
          onPress: () => void onBlock(),
          disabled: busy || !targetUserId,
        },
        {
          key: 'report',
          label: t('profile.report', 'Signaler ce compte'),
          icon: { ios: 'exclamationmark.triangle', android: 'warning', web: 'warning' } as const,
          destructive: true,
          onPress: onReport,
          disabled: !targetUserId,
        },
      ];

  return (
    <>
      {customButton ? (
        customButton({ onPress: () => setOpen(true) })
      ) : (
        <Pressable
          onPress={() => setOpen(true)}
          hitSlop={8}
          style={styles.btn}
          accessibilityLabel={t('profile.more', 'Plus d’options')}
        >
          <SymbolView
            name={{ ios: 'ellipsis', android: 'more_horiz', web: 'more_horiz' }}
            size={20}
            tintColor={theme.textSecondary}
            weight="regular"
          />
        </Pressable>
      )}
      <ActionSheet visible={open} groups={[{ items }]} onClose={() => setOpen(false)} />
      {targetUserId ? (
        <ReportSheet
          visible={reportOpen}
          targetId={targetUserId}
          targetType="user"
          onClose={() => setReportOpen(false)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  btn: {
    padding: 4,
  },
});
