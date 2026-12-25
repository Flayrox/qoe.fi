// =====================================================================
// 🗂️ feed-states — États vide / fin / erreur du feed
// =====================================================================
// Composants partagés : NativeEmptyState, NativeErrorState, NativeText.
// =====================================================================

import { CheckCircle2, Search } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { NativeEmptyState, NativeErrorState, NativeText, useNativeTheme } from '@/components/ui';
import { t } from '@/lib/i18n';

/** Feed vide : invite à suivre des comptes / découvrir. */
export function FeedEmptyState({ onExplore }: { onExplore: () => void }) {
  const { palette } = useNativeTheme();
  return (
    <NativeEmptyState
      icon={<Search size={28} color={palette.primary} strokeWidth={2} />}
      message={t(
        'feed.empty',
        'Votre fil est vide ! Suivez des publications pour voir leurs pensées.'
      )}
      action={{
        label: t('feed.find', 'Trouver des comptes'),
        onPress: onExplore,
      }}
    />
  );
}

/** Fin de feed. */
export function FeedEndOfFeed() {
  const { palette } = useNativeTheme();
  return (
    <View style={[styles.end, { borderTopColor: palette.border }]}>
      <CheckCircle2 size={26} color={palette.textTertiary} strokeWidth={1.8} />
      <NativeText variant="footnote" tone="secondary" align="center">
        {t('feed.end_long', 'Vous avez tout vu ! Suivez plus de comptes pour enrichir votre fil.')}
      </NativeText>
    </View>
  );
}

/** Erreur de chargement du feed avec retry. */
export function FeedErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <NativeErrorState
      message={message}
      onRetry={onRetry}
      retryLabel={t('common.retry', 'Réessayer')}
    />
  );
}

const styles = StyleSheet.create({
  end: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 32,
    paddingHorizontal: 24,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
