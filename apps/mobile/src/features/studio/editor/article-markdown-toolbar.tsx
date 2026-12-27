// =====================================================================
// 🛠️ article-markdown-toolbar.tsx — Barre Markdown + bascule Aperçu
// =====================================================================

import { Eye, Pencil, type LucideIcon } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import {
  NATIVE_RADII,
  NATIVE_SPACING,
  NativeSpinner,
  NativeText,
  useNativeTheme,
} from '@/components/ui';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

export interface ArticleToolbarItem {
  key: string;
  label: string;
  icon: LucideIcon;
  onPress: () => void;
  loading?: boolean;
  active?: boolean;
  disabled?: boolean;
}

export interface ArticleMarkdownToolbarProps {
  items: readonly ArticleToolbarItem[];
  busy: boolean;
  previewMode: boolean;
  bottomPadding: number;
  onTogglePreview: () => void;
}

export function ArticleMarkdownToolbar({
  items,
  busy,
  previewMode,
  bottomPadding,
  onTogglePreview,
}: ArticleMarkdownToolbarProps) {
  const { palette } = useNativeTheme();

  return (
    <View
      style={[
        styles.toolbar,
        {
          backgroundColor: palette.background,
          borderTopColor: palette.border,
          paddingBottom: bottomPadding,
        },
      ]}
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="always"
        contentContainerStyle={styles.toolbarScroll}
        style={styles.flex}
      >
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Pressable
              key={item.key}
              onPress={item.onPress}
              disabled={busy || item.loading || item.disabled}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              style={({ pressed }) => [
                styles.toolBtn,
                item.active ? { backgroundColor: palette.surfaceElevated } : null,
                item.disabled ? styles.disabled : null,
                pressed ? styles.pressed : null,
              ]}
            >
              {item.loading ? (
                <NativeSpinner size="small" color={palette.primary} />
              ) : (
                <Icon
                  size={19}
                  color={item.active ? palette.primary : palette.textSecondary}
                  strokeWidth={item.active ? 2.2 : 1.9}
                />
              )}
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={[styles.toolbarDivider, { backgroundColor: palette.border }]} />

      <Pressable
        onPress={() => {
          playHaptic('Selection');
          onTogglePreview();
        }}
        hitSlop={4}
        accessibilityRole="button"
        accessibilityLabel={
          previewMode
            ? t('studio.action_edit_mode', 'Revenir à l’écriture')
            : t('studio.action_preview_mode', 'Aperçu')
        }
        style={({ pressed }) => [
          styles.previewToggle,
          {
            backgroundColor: previewMode ? palette.primarySoft : palette.surfaceElevated,
            borderColor: previewMode ? palette.primary : palette.border,
          },
          pressed ? styles.pressed : null,
        ]}
      >
        {previewMode ? (
          <Pencil size={15} color={palette.primary} strokeWidth={2.1} />
        ) : (
          <Eye size={15} color={palette.text} strokeWidth={2} />
        )}
        <NativeText
          variant="caption"
          color={previewMode ? palette.primary : palette.text}
          style={styles.previewToggleLabel}
        >
          {previewMode ? t('studio.write_short', 'Écrire') : t('studio.preview_short', 'Aperçu')}
        </NativeText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  pressed: {
    opacity: 0.68,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: NATIVE_SPACING.sm,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  toolbarScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  toolBtn: {
    width: 38,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolbarDivider: {
    width: StyleSheet.hairlineWidth,
    height: 22,
  },
  previewToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: NATIVE_RADII.pill,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    flexShrink: 0,
  },
  previewToggleLabel: {
    fontWeight: '600',
  },
  disabled: {
    opacity: 0.35,
  },
});
