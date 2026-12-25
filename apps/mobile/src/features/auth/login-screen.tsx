import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';

import {
  NativeButton,
  NativeCard,
  NativeInlineMessage,
  NativeScreen,
  NativeText,
  NativeTextField,
  useNativeTheme,
} from '@/components/ui';
import { useAuth } from '@/features/auth/auth-provider';
import { t } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { Spacing } from '@/constants/theme';

type Mode = 'signin' | 'signup';

export function LoginScreen() {
  const { signIn, signUp } = useAuth();
  const { palette } = useNativeTheme();

  const [mode, setMode] = useState<Mode>('signin');
  const [fullName, setFullName] = useState('');
  // Aucun identifiant de démonstration pré-rempli : un build de preview
  // (__DEV__ vrai) ne doit pas exposer un compte ou un mot de passe réel.
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resetting, setResetting] = useState(false);

  const isSignup = mode === 'signup';

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
    setNotice(null);
  }

  async function handleForgotPassword() {
    if (!email.trim()) {
      setError(t('login.error_email_required', 'Entrez votre adresse email d’abord'));
      return;
    }
    if (resetting) return;
    setResetting(true);
    setError(null);
    setNotice(null);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim());
      if (resetError) {
        setError(resetError.message);
      } else {
        setNotice(
          t(
            'login.reset_sent',
            'Si un compte existe pour cet email, un lien de réinitialisation a été envoyé.'
          )
        );
      }
    } catch {
      setError(t('login.reset_error', 'Envoi impossible pour le moment.'));
    } finally {
      setResetting(false);
    }
  }

  async function handleSubmit() {
    if (!email.trim() || !password || (isSignup && !fullName.trim())) {
      setError(t('login.error_missing_fields', 'Veuillez remplir tous les champs'));
      return;
    }
    setSubmitting(true);
    setError(null);
    setNotice(null);

    const result = isSignup
      ? await signUp(email.trim(), password, fullName.trim())
      : await signIn(email.trim(), password);

    if (result.error) {
      setError(result.error);
    } else if (result.needsConfirmation) {
      setNotice(
        t(
          'login.confirm_email',
          'Un email de confirmation vous a été envoyé. Vérifiez votre boîte mail.'
        )
      );
    }
    setSubmitting(false);
  }

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <NativeScreen edges={['top', 'bottom']} contentContainerStyle={styles.screen}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.centered}
        >
          <View style={styles.header}>
            <NativeText variant="display" align="center">
              {isSignup
                ? t('login.title_signup', 'Créer un compte')
                : t('login.title_login', 'Connexion')}
            </NativeText>
            <NativeText variant="footnote" tone="secondary" align="center">
              {isSignup
                ? t('login.subtitle_signup', 'Rejoignez la souveraineté des médias')
                : t('login.subtitle_login', 'Accédez à votre espace souverain')}
            </NativeText>
          </View>

          <NativeCard variant="elevated" padding="lg" style={styles.form}>
            {isSignup ? (
              <NativeTextField
                label={t('login.label_name', 'Nom complet')}
                value={fullName}
                onChangeText={setFullName}
                placeholder={t('login.placeholder_name', 'Jean Dupont')}
                autoComplete="name"
                textContentType="name"
              />
            ) : null}

            <NativeTextField
              label={t('login.label_email', 'Adresse email')}
              value={email}
              onChangeText={setEmail}
              placeholder={t('login.placeholder_email', 'vous@exemple.fr')}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              textContentType="emailAddress"
            />

            <NativeTextField
              label={t('login.label_password', 'Mot de passe')}
              value={password}
              onChangeText={setPassword}
              placeholder={t('login.placeholder_password', '••••••••')}
              secureTextEntry
              autoComplete={isSignup ? 'new-password' : 'password'}
              textContentType={isSignup ? 'newPassword' : 'password'}
              onSubmitEditing={handleSubmit}
            />

            {!isSignup ? (
              <NativeButton
                label={t('login.forgot_password', 'Mot de passe oublié ?')}
                onPress={() => void handleForgotPassword()}
                loading={resetting}
                variant="ghost"
                size="sm"
                style={styles.forgot}
              />
            ) : null}

            {error ? <NativeInlineMessage message={error} tone="danger" /> : null}
            {notice ? <NativeInlineMessage message={notice} tone="success" /> : null}

            <NativeButton
              label={
                isSignup
                  ? t('login.button_signup', "S'inscrire")
                  : t('login.button_login', 'Se connecter')
              }
              onPress={() => void handleSubmit()}
              loading={submitting}
              variant="primary"
              size="md"
              fullWidth
              style={styles.submit}
            />

            <NativeButton
              label={
                isSignup
                  ? t('login.switch_login', 'Déjà un compte ? Se connecter')
                  : t('login.switch_signup', "Pas encore de compte ? S'inscrire")
              }
              onPress={() => switchMode(isSignup ? 'signin' : 'signup')}
              variant="ghost"
              size="sm"
              fullWidth
            />
          </NativeCard>
        </KeyboardAvoidingView>
      </NativeScreen>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  screen: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
  },
  centered: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    gap: Spacing.lg,
  },
  header: {
    alignItems: 'center',
    gap: Spacing.sm,
  },
  form: {
    gap: Spacing.md,
    width: '100%',
  },
  submit: {
    marginTop: Spacing.xs,
  },
  forgot: {
    alignSelf: 'flex-end',
  },
});
