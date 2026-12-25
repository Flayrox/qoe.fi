// =====================================================================
// ↗️ ShareMenu — Menu léger de partage d'une pensée (NativeDropdownMenu)
// =====================================================================

import * as WebBrowser from 'expo-web-browser';
import { Globe, Link2, Share as ShareIcon } from 'lucide-react-native';
import { Share, StyleSheet, View } from 'react-native';

import { NativeDropdownMenu, type NativeMenuAction, useNativeTheme } from '@/components/ui';
import { Toast } from '@/components/ui/toast';
import { copyText } from '@/lib/clipboard';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

export function ShareMenuButton({ url, size = 18 }: { url: string; size?: number }) {
  const { palette } = useNativeTheme();

  const actions: NativeMenuAction[] = [
    {
      id: 'copy',
      title: t('share.copy_link', 'Copier le lien'),
      icon: Link2,
      sfSymbol: 'link',
    },
    {
      id: 'share',
      title: t('share.share', 'Partager…'),
      icon: ShareIcon,
      sfSymbol: 'square.and.arrow.up',
    },
    {
      id: 'open',
      title: t('share.open', 'Ouvrir dans le navigateur'),
      icon: Globe,
      sfSymbol: 'safari',
    },
  ];

  const handleSelect = (id: string) => {
    playHaptic('Light');
    if (id === 'copy') {
      void copyText(url).then(() => {
        Toast.show(t('share.copied', 'Lien copié'), 'success');
      });
      return;
    }
    if (id === 'share') {
      void Share.share({ message: url, url }).catch(() => {});
      return;
    }
    if (id === 'open') {
      void WebBrowser.openBrowserAsync(url);
    }
  };

  return (
    <NativeDropdownMenu actions={actions} onSelect={handleSelect}>
      <View
        style={styles.trigger}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={t('share.share', 'Partager')}
      >
        <ShareIcon size={size} color={palette.textSecondary} strokeWidth={1.85} />
      </View>
    </NativeDropdownMenu>
  );
}

const styles = StyleSheet.create({
  trigger: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 28,
    minHeight: 28,
  },
});
