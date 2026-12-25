// =====================================================================
// 🚩 ReportSheet — signalement motivé (pensée, article, compte, commentaire)
// =====================================================================
// Même contrat que la modale web (motif + détails, 500 caractères max),
// construit uniquement avec les primitives `@qoe/ui/native`.
// =====================================================================

import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import {
  NativeButton,
  NativeCard,
  NativeInlineMessage,
  NativeText,
  NativeTextField,
  NATIVE_SPACING,
  useNativeTheme,
} from '@qoe/ui/native';
import { apiClient } from '@/lib/api';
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
        setError(res.error);
        return;
      }
      Toast.show(t('report.success', 'Signalement envoyé à la modération. Merci.'), 'success');
      onReported?.();
      onClose();
    } catch {
      setError(t('report.error_network', 'Erreur réseau : le signalement n’a pas été envoyé.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: palette.shadow }]}
          accessibilityLabel={t('common.close', 'Fermer')}
          onPress={onClose}
        />
        <NativeCard variant="elevated" padding="lg" style={styles.card}>
          <NativeText variant="subheading">{t('report.title', 'Signaler ce contenu')}</NativeText>
          <NativeText variant="footnote" tone="secondary">
            {t('report.subtitle', 'Choisissez un motif. La modération sera prévenue.')}
          </NativeText>

          <View style={styles.reasons}>
            {REPORT_REASONS.map((item) => (
              <NativeButton
                key={item.id}
                label={t(`report.reason_${item.id}`, item.label)}
                onPress={() => setReason(item.id)}
                variant={reason === item.id ? 'primary' : 'outline'}
                size="sm"
              />
            ))}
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
              onPress={() => void submit()}
              loading={busy}
              variant="destructive"
              size="md"
            />
          </View>
        </NativeCard>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    padding: NATIVE_SPACING.md,
  },
  card: {
    gap: NATIVE_SPACING.sm,
  },
  reasons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: NATIVE_SPACING.xs,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: NATIVE_SPACING.sm,
  },
});
