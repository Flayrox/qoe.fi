// =====================================================================
// 🎛️ HighlightRowActions — Gérer un de ses surlignages (mobile)
// =====================================================================
// Deux boutons compacts pour un surlignage qu'on possède :
//   - basculer privé ↔ public (PATCH /v1/highlights/{id})
//   - supprimer, avec confirmation native (DELETE /v1/highlights/{id})
// 100 % Lucide + `useNativeTheme()` + `NativeText`.
// =====================================================================

import { useQueryClient } from '@tanstack/react-query';
import { Globe, Lock, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { NativeSpinner, NativeText, Toast, useNativeTheme } from '@/components/ui';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

export function HighlightRowActions({
  highlightId,
  isPublic,
}: {
  highlightId: string;
  isPublic: boolean;
}) {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);

  const refreshLists = () => {
    void queryClient.invalidateQueries({ queryKey: ['highlights'] });
    void queryClient.invalidateQueries({ queryKey: ['library', 'highlights'] });
  };

  const toggleVisibility = async () => {
    if (busy) return;
    playHaptic('Light');
    setBusy(true);
    try {
      const res = await apiClient.updateHighlight(highlightId, { isPublic: !isPublic });
      if (!res.ok) throw new Error(res.error);
      Toast.show(
        res.data.isPublic
          ? t('highlights.made_public', 'Surlignage rendu public')
          : t('highlights.made_private', 'Surlignage rendu privé'),
        'success'
      );
      refreshLists();
    } catch {
      Toast.show(t('highlights.error', 'Impossible de mettre à jour'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = () => {
    playHaptic('Light');
    Alert.alert(
      t('highlights.delete_confirm_title', 'Supprimer ce surlignage ?'),
      t('highlights.delete_confirm_message', 'Cette action est définitive.'),
      [
        { text: t('common.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('common.delete', 'Supprimer'),
          style: 'destructive',
          onPress: () => void remove(),
        },
      ]
    );
  };

  const remove = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await apiClient.deleteHighlight(highlightId);
      if (!res.ok) throw new Error(res.error);
      Toast.show(t('highlights.delete_done', 'Surlignage supprimé'), 'success');
      refreshLists();
    } catch {
      Toast.show(t('highlights.error', 'Impossible de mettre à jour'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.row}>
      {busy ? (
        <NativeSpinner size="small" color={palette.textSecondary} />
      ) : (
        <>
          <Pressable
            onPress={() => void toggleVisibility()}
            hitSlop={8}
            accessibilityRole="button"
            style={({ pressed }) => [styles.action, pressed && styles.pressed]}
          >
            <View style={styles.actionRow}>
              {isPublic ? (
                <Lock size={14} color={palette.textSecondary} strokeWidth={1.9} />
              ) : (
                <Globe size={14} color={palette.textSecondary} strokeWidth={1.9} />
              )}
              <NativeText variant="caption" tone="secondary">
                {isPublic
                  ? t('highlights.make_private', 'Rendre privé')
                  : t('highlights.make_public', 'Rendre public')}
              </NativeText>
            </View>
          </Pressable>
          <Pressable
            onPress={confirmDelete}
            hitSlop={8}
            accessibilityRole="button"
            style={({ pressed }) => [styles.action, pressed && styles.pressed]}
          >
            <View style={styles.actionRow}>
              <Trash2 size={14} color={palette.destructive} strokeWidth={1.9} />
              <NativeText variant="caption" tone="danger">
                {t('highlights.delete', 'Supprimer')}
              </NativeText>
            </View>
          </Pressable>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 28,
  },
  action: {
    paddingVertical: 4,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pressed: {
    opacity: 0.65,
  },
});
