// =====================================================================
// 🚩 ReportSheet — signalement motivé (pensée, article, compte, commentaire)
// =====================================================================
// Même contrat que la modale web (motif + détails, 500 caractères max),
// monté dans `NativeSheet` (verre liquide chrome, 100 % Lucide, 0 hex).
// =====================================================================

import { Check, Flag } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  NATIVE_SPACING,
  NativeButton,
  NativeFilterChip,
  NativeInlineMessage,
  NativeSheet,
  NativeTextField,
  useNativeTheme,
} from '@qoe/ui/native';

import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

import { Toast } from './toast';

export type ReportTargetType = 'thought' | 'article' | 'user' | 'comment';

const REPORT_REASONS = [
  { id: 'spam', label: 'Spam ou publicité indésirable' },
  { id: 'harassment', label: 'Harcèlement ou intimidation' },
  { id: 'hate_speech', label: 'Discours haineux ou injurieux' },
  { id: 'misleading', label: 'Fausse information / Désinformation' },
  { id: 'other', label: 'Autre raison' },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]['id'];

export function ReportSheet({
  visible,
  targetId,
  targetType,
  onClose,
  onReported,
}: {
  visible: boolean;
  targetId: string;
  targetType: ReportTargetType;
  onClose: () => void;
  onReported?: () => void;
}) {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const [reason, setReason] = useState<ReportReason>('spam');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setReason('spam');
    setDetails('');
    setError(null);
    setBusy(false);
  }, [visible]);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiClient.createReport({
        targetId,
        targetType,
        reason,
        details: details.trim() || undefined,
      });
      if (!res.ok) {
        playHaptic('Error');
        setError(res.error);
        return;
      }
      playHaptic('Success');
      Toast.show(t('report.success', 'Signalement envoyé à la modération. Merci.'), 'success');
      onReported?.();
      onClose();
    } catch {
      playHaptic('Error');
      setError(t('report.error_network', 'Erreur réseau : le signalement n’a pas été envoyé.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <NativeSheet
      visible={visible}
      onClose={onClose}
      title={t('report.title', 'Signaler ce contenu')}
      subtitle={t('report.subtitle', 'Choisissez un motif. La modération sera prévenue.')}
      bottomInset={insets.bottom}
      cancelLabel={t('common.cancel', 'Annuler')}
      closeAccessibilityLabel={t('common.close', 'Fermer')}
    >
      <View style={styles.body}>
        <View style={styles.reasons}>
          {REPORT_REASONS.map((item) => {
            const selected = reason === item.id;
            return (
              <NativeFilterChip
                key={item.id}
                label={t(`report.reason_${item.id}`, item.label)}
                selected={selected}
                tone="brand"
                disabled={busy}
                icon={
                  selected ? (
                    <Check size={14} color={palette.primary} strokeWidth={2.3} />
                  ) : undefined
                }
                onPress={() => {
                  playHaptic('Selection');
                  setReason(item.id);
                }}
              />
            );
          })}
        </View>

        <NativeTextField
          label={t('report.details', 'Détails (optionnel)')}
          value={details}
          onChangeText={setDetails}
          placeholder={t('report.details_placeholder', 'Expliquez le problème…')}
          multiline
          maxLength={500}
          editable={!busy}
        />

        {error ? <NativeInlineMessage message={error} tone="danger" /> : null}

        <View style={styles.actions}>
          <NativeButton
            label={t('common.cancel', 'Annuler')}
            onPress={onClose}
            disabled={busy}
            variant="ghost"
            size="md"
          />
          <NativeButton
            label={t('report.submit', 'Envoyer le signalement')}
            icon={<Flag size={16} color={palette.onDestructive} strokeWidth={2} />}
            onPress={() => void submit()}
            loading={busy}
            variant="destructive"
            size="md"
          />
        </View>
      </View>
    </NativeSheet>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: NATIVE_SPACING.gutter,
    paddingHorizontal: 4,
    paddingBottom: 4,
  },
  reasons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: NATIVE_SPACING.sm,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: NATIVE_SPACING.sm,
    marginTop: NATIVE_SPACING.xs,
  },
});
