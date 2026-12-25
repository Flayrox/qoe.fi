// =====================================================================
// 🔽 ShowMoreTextButton — Bouton « Voir plus / Voir moins »
// =====================================================================

import { Pressable, StyleSheet } from 'react-native';

import { NativeText } from '@/components/ui';
import { t } from '@/lib/i18n';

export function ShowMoreTextButton({
  expanded,
  onPress,
}: {
  expanded: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} hitSlop={10} style={styles.selfStart} accessibilityRole="button">
      {({ pressed }) => (
        <NativeText
          variant="footnoteStrong"
          tone="brand"
          style={[styles.text, pressed ? styles.pressed : null]}
        >
          {expanded ? t('feed.show_less', 'Voir moins') : t('feed.show_more', 'Voir plus')}
        </NativeText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  selfStart: {
    alignSelf: 'flex-start',
    marginTop: 4,
  },
  text: {
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.6,
  },
});
