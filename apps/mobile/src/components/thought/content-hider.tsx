// =====================================================================
// 🙈 ContentHider — Masque le contenu sensible/masqué (100 % Lucide)
// =====================================================================

import { EyeOff } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { NATIVE_RADII, NativeText, useNativeTheme } from '@/components/ui';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

export function ContentHider({
  hidden,
  reason,
  children,
}: {
  hidden: boolean;
  reason?: string;
  children: ReactNode;
}) {
  const { palette } = useNativeTheme();
  const [revealed, setRevealed] = useState(false);

  if (!hidden || revealed) {
    return <>{children}</>;
  }

  return (
    <View
      style={[
        styles.wrap,
        {
          borderColor: palette.border,
          backgroundColor: palette.surfaceElevated,
        },
      ]}
    >
      <View style={styles.iconRow}>
        <EyeOff size={16} color={palette.textSecondary} strokeWidth={1.9} />
        <NativeText variant="caption" tone="secondary" style={styles.reason}>
          {reason ?? t('post.hidden_reason', 'Contenu masqué par l’auteur')}
        </NativeText>
      </View>
      <Pressable
        onPress={() => {
          playHaptic('Light');
          setRevealed(true);
        }}
        hitSlop={8}
        accessibilityRole="button"
      >
        <NativeText variant="caption" tone="brand" style={styles.reveal}>
          {t('post.reveal', 'Afficher')}
        </NativeText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginTop: 6,
  },
  iconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  reason: {
    flexShrink: 1,
  },
  reveal: {
    fontWeight: '600',
  },
});
