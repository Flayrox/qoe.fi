// =====================================================================
// ⋯ ProfileMenu — Menu d'actions d'un profil (100 % Lucide)
// =====================================================================
// Copier le lien, ouvrir dans le navigateur, masquer/bloquer (API réelle)
// et signaler (formulaire motivé). Unifié sur le thème natif.
// Utilise `NativeDropdownMenu` (UIMenu / M3 / fallback NativeSheet)
// quand aucun trigger custom ne gère son propre `onPress`.
// =====================================================================

import * as WebBrowser from 'expo-web-browser';
import { Ban, Ellipsis, ExternalLink, Link2, TriangleAlert, VolumeX } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import {
  ActionSheet,
  NativeDropdownMenu,
  ReportSheet,
  Toast,
  useNativeTheme,
  type NativeMenuAction,
} from '@/components/ui';
import { apiClient } from '@/lib/api';
import { copyText } from '@/lib/clipboard';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

export function ProfileMenuButton({
  username,
  isOwn,
  targetUserId,
  trigger,
  customButton,
}: {
  username: string;
  isOwn?: boolean;
  /** User.id du profil cible (masquer/bloquer/signaler). */
  targetUserId?: string | null;
  /** Déclencheur visuel encapsulé directement dans `NativeDropdownMenu` (UIMenu). */
  trigger?: ReactNode;
  customButton?: (props: { onPress: () => void }) => ReactNode;
}) {
  const { palette } = useNativeTheme();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const url = `https://qoe.fi/@${username}`;

  const onCopy = async () => {
    setSheetOpen(false);
    playHaptic('Light');
    await copyText(url);
    Toast.show(t('profile.link_copied', 'Lien du profil copié'), 'success');
  };

  const onOpen = () => {
    setSheetOpen(false);
    playHaptic('Light');
    void WebBrowser.openBrowserAsync(url);
  };

  const onMute = async () => {
    setSheetOpen(false);
    if (!targetUserId || busy) return;
    setBusy(true);
    const res = await apiClient.toggleMuteUser(targetUserId);
    setBusy(false);
    playHaptic(res.ok ? 'Success' : 'Error');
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
    setSheetOpen(false);
    if (!targetUserId || busy) return;
    setBusy(true);
    const res = await apiClient.toggleBlockUser(targetUserId);
    setBusy(false);
    playHaptic(res.ok ? 'Warning' : 'Error');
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
    setSheetOpen(false);
    if (!targetUserId) {
      Toast.show(t('profile.report_unavailable', 'Signalement indisponible pour ce profil'));
      return;
    }
    setReportOpen(true);
  };

  const handleSelect = (actionId: string) => {
    switch (actionId) {
      case 'copy':
        void onCopy();
        break;
      case 'open':
        onOpen();
        break;
      case 'mute':
        void onMute();
        break;
      case 'block':
        void onBlock();
        break;
      case 'report':
        onReport();
        break;
    }
  };

  const baseActions: NativeMenuAction[] = [
    {
      id: 'copy',
      title: t('profile.copy_link', 'Copier le lien'),
      icon: Link2,
      sfSymbol: 'link',
    },
    {
      id: 'open',
      title: t('profile.open', 'Ouvrir le profil'),
      icon: ExternalLink,
      sfSymbol: 'safari',
    },
  ];

  const menuActions: NativeMenuAction[] = isOwn
    ? baseActions
    : [
        ...baseActions,
        {
          id: 'mute',
          title: t('profile.mute', 'Masquer ce compte'),
          icon: VolumeX,
          sfSymbol: 'speaker.slash',
          disabled: busy || !targetUserId,
        },
        {
          id: 'block',
          title: t('profile.block', 'Bloquer ce compte'),
          icon: Ban,
          sfSymbol: 'person.crop.circle.badge.xmark',
          destructive: true,
          disabled: busy || !targetUserId,
        },
        {
          id: 'report',
          title: t('profile.report', 'Signaler ce compte'),
          icon: TriangleAlert,
          sfSymbol: 'exclamationmark.triangle',
          destructive: true,
          disabled: !targetUserId,
        },
      ];

  const sheetItems = menuActions.map((action) => ({
    key: action.id,
    label: action.title,
    icon: action.icon,
    destructive: action.destructive,
    disabled: action.disabled,
    onPress: () => handleSelect(action.id),
  }));

  return (
    <>
      {trigger ? (
        <NativeDropdownMenu actions={menuActions} onSelect={handleSelect}>
          {trigger}
        </NativeDropdownMenu>
      ) : customButton ? (
        <>
          {customButton({
            onPress: () => {
              playHaptic('Light');
              setSheetOpen(true);
            },
          })}
          <ActionSheet
            visible={sheetOpen}
            groups={[{ items: sheetItems }]}
            onClose={() => setSheetOpen(false)}
          />
        </>
      ) : (
        <NativeDropdownMenu actions={menuActions} onSelect={handleSelect}>
          <Pressable
            hitSlop={8}
            style={styles.btn}
            accessibilityLabel={t('profile.more', 'Plus d’options')}
          >
            <Ellipsis size={20} color={palette.textSecondary} strokeWidth={2} />
          </Pressable>
        </NativeDropdownMenu>
      )}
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
