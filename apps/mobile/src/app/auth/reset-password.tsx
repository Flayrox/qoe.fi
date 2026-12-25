// =====================================================================
// 🔐 /auth/reset-password — Réinitialisation du mot de passe (deep link)
// =====================================================================
// Écran natif atteint depuis un lien de récupération Supabase.
// Utilise supabase.auth.updateUser({ password }) + NativeKeyboardAwareScrollView.
// =====================================================================

import { router, useLocalSearchParams } from 'expo-router';
import { CheckCircle2, Eye, EyeOff, KeyRound, Lock } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  NativeButton,
  NativeCard,
  NativeIconButton,
  NativeInlineMessage,
  NativeKeyboardAwareScrollView,
  NativeText,
  NativeTextField,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';

const MIN_PASSWORD_LENGTH = 8;

export default function ResetPasswordRoute() {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    access_token?: string;
    refresh_token?: string;
    token_hash?: string;
    type?: string;
  }>();

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [hydrating, setHydrating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  // Hydrate la session recovery si le deep link porte des jetons explicites.
  useEffect(() => {
    let active = true;
    const accessToken = typeof params.access_token === 'string' ? params.access_token : '';
    const refreshToken = typeof params.refresh_token === 'string' ? params.refresh_token : '';
    const tokenHash = typeof params.token_hash === 'string' ? params.token_hash : '';
    if (!accessToken && !tokenHash) return;

    setHydrating(true);
    setError(null);
    const run = async () => {
      try {
        if (accessToken && refreshToken) {
          const { error: sessionErr } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (sessionErr && active) setError(sessionErr.message);
        } else if (tokenHash) {
          const { error: otpErr } = await supabase.auth.verifyOtp({
            type: 'recovery',
            token_hash: tokenHash,
          });
          if (otpErr && active) setError(otpErr.message);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : t('auth.reset_link_invalid', 'Lien de réinitialisation invalide ou expiré.')
          );
        }
      } finally {
        if (active) setHydrating(false);
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [params.access_token, params.refresh_token, params.token_hash]);

  const tooShort = password.length > 0 && password.length < MIN_PASSWORD_LENGTH;
  const mismatch = confirm.length > 0 && password !== confirm;
  const canSubmit =
    password.length >= MIN_PASSWORD_LENGTH && password === confirm && !submitting && !hydrating;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const { error: updateErr } = await supabase.auth.updateUser({ password });
      if (updateErr) {
        playHaptic('Error');
        setError(
          updateErr.message || t('auth.reset_failed', 'Impossible de modifier le mot de passe.')
        );
        return;
      }
      playHaptic('Success');
      setDone(true);
      Toast.show(t('auth.reset_success_toast', 'Mot de passe mis à jour.'), 'success');
    } catch (err) {
      playHaptic('Error');
      setError(
        err instanceof Error
          ? err.message
          : t('auth.reset_failed', 'Impossible de modifier le mot de passe.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <CustomSubHeader
        title={t('auth.reset_title', 'Nouveau mot de passe')}
        subtitle={t('auth.reset_subtitle', 'Sécurité du compte')}
      />

      <NativeKeyboardAwareScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + 76,
            paddingBottom: Math.max(insets.bottom, 16) + Spacing.lg,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        bottomOffset={28}
      >
        {done ? (
          <NativeCard variant="outlined" padding="lg" style={styles.doneCard}>
            <View style={[styles.iconBadge, { backgroundColor: palette.surfaceElevated }]}>
              <CheckCircle2 size={28} color={palette.success} strokeWidth={2} />
            </View>
            <NativeText variant="heading" align="center">
              {t('auth.reset_done_title', 'Mot de passe mis à jour')}
            </NativeText>
            <NativeText variant="footnote" tone="secondary" align="center">
              {t(
                'auth.reset_done_desc',
                'Votre nouveau mot de passe est actif. Vous pouvez reprendre votre lecture.'
              )}
            </NativeText>
            <NativeButton
              label={t('auth.reset_done_cta', 'Continuer vers l’accueil')}
              variant="primary"
              size="lg"
              fullWidth
              onPress={() => router.replace('/')}
            />
          </NativeCard>
        ) : (
          <NativeCard variant="outlined" padding="lg" style={styles.formCard}>
            <View style={[styles.iconBadge, { backgroundColor: palette.primarySoft }]}>
              <KeyRound size={24} color={palette.primary} strokeWidth={2} />
            </View>
            <NativeText variant="heading">
              {t('auth.reset_heading', 'Choisissez un nouveau mot de passe')}
            </NativeText>
            <NativeText variant="footnote" tone="secondary">
              {t(
                'auth.reset_hint',
                'Utilisez au moins {min} caractères pour sécuriser votre compte.',
                { min: MIN_PASSWORD_LENGTH }
              )}
            </NativeText>

            <NativeTextField
              label={t('auth.new_password', 'Nouveau mot de passe')}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="newPassword"
              placeholder={t('auth.new_password_placeholder', 'Au moins 8 caractères')}
              leftSlot={<Lock size={16} color={palette.textTertiary} strokeWidth={1.85} />}
              rightSlot={
                <NativeIconButton
                  icon={
                    showPassword ? (
                      <EyeOff size={18} color={palette.textSecondary} strokeWidth={1.85} />
                    ) : (
                      <Eye size={18} color={palette.textSecondary} strokeWidth={1.85} />
                    )
                  }
                  accessibilityLabel={
                    showPassword
                      ? t('auth.hide_password', 'Masquer le mot de passe')
                      : t('auth.show_password', 'Afficher le mot de passe')
                  }
                  onPress={() => {
                    playHaptic('Selection');
                    setShowPassword((prev) => !prev);
                  }}
                />
              }
              error={
                tooShort
                  ? t('auth.password_too_short', 'Minimum {min} caractères requis.', {
                      min: MIN_PASSWORD_LENGTH,
                    })
                  : undefined
              }
              editable={!submitting && !hydrating}
            />

            <NativeTextField
              label={t('auth.confirm_password', 'Confirmer le mot de passe')}
              value={confirm}
              onChangeText={setConfirm}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="newPassword"
              placeholder={t('auth.confirm_password_placeholder', 'Ressaisissez le mot de passe')}
              leftSlot={<Lock size={16} color={palette.textTertiary} strokeWidth={1.85} />}
              error={
                mismatch
                  ? t('auth.passwords_mismatch', 'Les deux mots de passe ne correspondent pas.')
                  : undefined
              }
              editable={!submitting && !hydrating}
            />

            {error ? <NativeInlineMessage tone="danger" message={error} /> : null}

            <NativeButton
              label={t('auth.reset_submit', 'Enregistrer le mot de passe')}
              variant="primary"
              size="lg"
              fullWidth
              loading={submitting || hydrating}
              disabled={!canSubmit}
              onPress={() => void handleSubmit()}
            />
          </NativeCard>
        )}
      </NativeKeyboardAwareScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  content: {
    paddingHorizontal: Spacing.three,
  },
  formCard: {
    gap: Spacing.three,
  },
  doneCard: {
    alignItems: 'center',
    gap: Spacing.three,
  },
  iconBadge: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
