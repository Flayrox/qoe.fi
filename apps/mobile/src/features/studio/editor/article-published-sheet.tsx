import { router, type Href } from 'expo-router';
import { Check, Feather, Share2 } from 'lucide-react-native';
import { Share, StyleSheet, View } from 'react-native';

import {
  NATIVE_SPACING,
  NativeButton,
  NativeSheet,
  NativeText,
  useNativeTheme,
} from '@/components/ui';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

type ArticlePublishedSheetProps = {
  visible: boolean;
  bottomInset: number;
  title: string;
  shareUrl?: string | null;
  onClose: () => void;
};

export function ArticlePublishedSheet({
  visible,
  bottomInset,
  title,
  shareUrl,
  onClose,
}: ArticlePublishedSheetProps) {
  const { palette } = useNativeTheme();

  const handleAnnounce = () => {
    playHaptic('Light');
    const cleanTitle = title.trim();
    const initialText = shareUrl ? `${cleanTitle}\n\n${shareUrl}` : cleanTitle;
    onClose();
    router.push({
      pathname: '/compose',
      params: { initialText },
    } as Href);
  };

  const handleShare = async () => {
    playHaptic('Light');
    try {
      const message = shareUrl ? `${title.trim()}\n${shareUrl}` : title.trim();
      await Share.share(shareUrl ? { message, url: shareUrl } : { message });
    } catch {
      // partage annulé
    }
  };

  return (
    <NativeSheet
      visible={visible}
      onClose={onClose}
      bottomInset={bottomInset}
      cancelLabel={t('common.done', 'Terminer')}
      closeAccessibilityLabel={t('common.close', 'Fermer')}
      showCancel
    >
      <View style={styles.body}>
        <View style={[styles.badge, { backgroundColor: palette.primarySoft }]}>
          <Check size={24} color={palette.primary} strokeWidth={2.5} />
        </View>

        <View style={styles.copy}>
          <NativeText variant="editorialTitle" align="center">
            {t('studio.published_ritual_heading', 'C’est en ligne.')}
          </NativeText>
          {title.trim() ? (
            <NativeText
              variant="editorialSubtitle"
              tone="secondary"
              align="center"
              numberOfLines={3}
            >
              {title.trim()}
            </NativeText>
          ) : null}
        </View>

        <View style={styles.actions}>
          <NativeButton
            label={t('studio.published_announce_thought', 'Annoncer en pensée')}
            variant="primary"
            icon={<Feather size={16} color={palette.onPrimary} strokeWidth={2} />}
            onPress={handleAnnounce}
            fullWidth
          />
          <NativeButton
            label={t('studio.published_share_link', 'Partager le lien')}
            variant="secondary"
            icon={<Share2 size={16} color={palette.text} strokeWidth={2} />}
            onPress={() => void handleShare()}
            fullWidth
          />
        </View>
      </View>
    </NativeSheet>
  );
}

const styles = StyleSheet.create({
  body: {
    alignItems: 'center',
    gap: NATIVE_SPACING.md,
    paddingTop: NATIVE_SPACING.xs,
    paddingBottom: NATIVE_SPACING.xs,
  },
  badge: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: NATIVE_SPACING.sm,
  },
  actions: {
    alignSelf: 'stretch',
    gap: NATIVE_SPACING.sm,
    paddingTop: NATIVE_SPACING.xs,
  },
});
