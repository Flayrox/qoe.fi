import { router } from 'expo-router';
import { Eye, EyeOff } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LogoSymbol } from '@qoe/brand/native';
import {
  NativeButton,
  NativeCard,
  NativeInlineMessage,
  NativeText,
  NativeTextField,
  useNativeTheme,
} from '@/components/ui';
import { NativeKeyboardAwareScrollView } from '@/components/ui/keyboard';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-provider';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';

type Mode = 'signin' | 'signup';

const MIN_SIGNUP_PASSWORD_LENGTH = 8;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

interface FieldErrors {
  fullName?: string;
  email?: string;
  password?: string;
}

function isValidEmail(value: string): boolean {
  return EMAIL_PATTERN.test(value.trim());
}

function isNetworkError(message: string | undefined): boolean {
  const lower = (message ?? '').toLowerCase();
  return (
    lower.includes('failed to fetch') ||
    lower.includes('network') ||
    lower.includes('fetch') ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('abort')
  );
}

function unexpectedError(): string {
  return t('login.error_unexpected', 'Une erreur est survenue. Réessayez.');
}

export function LoginScreen() {
  const { signIn, signUp, signInWithMagicLink, signInWithOAuth } = useAuth();
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();

  const [mode, setMode] = useState<Mode>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [magicBusy, setMagicBusy] = useState(false);
  const [oauthBusy, setOauthBusy] = useState<'google' | 'apple' | null>(null);

  const isSignup = mode === 'signup';
  const anyBusy = submitting || resetting || magicBusy || oauthBusy !== null;

  function switchMode(next: Mode) {
    if (anyBusy) return;
    playHaptic('Selection');
    setMode(next);
    setFieldErrors({});
    setError(null);
    setNotice(null);
    setShowPassword(false);
  }

  function updateField(
    field: 'fullName' | 'email' | 'password',
    value: string,
    setter: (next: string) => void
  ) {
    setter(value);
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    setError(null);
  }

  function validateFields(): FieldErrors {
    const next: FieldErrors = {};
    if (isSignup && !fullName.trim()) {
      next.fullName = t('login.error_name_required', 'Entrez votre nom complet.');
    }
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      next.email = t('login.error_email_required', 'Entrez votre adresse email.');
    } else if (!isValidEmail(trimmedEmail)) {
      next.email = t('login.error_email_invalid', 'Adresse email invalide.');
    }
    if (!password) {
      next.password = t('login.error_password_required', 'Entrez votre mot de passe.');
    } else if (isSignup && password.length < MIN_SIGNUP_PASSWORD_LENGTH) {
      next.password = t(
        'login.error_password_short',
        'Le mot de passe doit contenir au moins {count} caractères.',
        { count: String(MIN_SIGNUP_PASSWORD_LENGTH) }
      );
    }
    return next;
  }

  async function handleForgotPassword() {
    if (anyBusy) return;
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      const message = t('login.error_email_required', 'Entrez votre adresse email d’abord');
      setFieldErrors({ email: message });
      setError(null);
      playHaptic('Error');
      return;
    }
    if (!isValidEmail(trimmedEmail)) {
      const message = t('login.error_email_invalid', 'Adresse email invalide.');
      setFieldErrors({ email: message });
      setError(null);
      playHaptic('Error');
      return;
    }
    setResetting(true);
    setFieldErrors({});
    setError(null);
    setNotice(null);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(trimmedEmail);
      if (resetError) {
        setError(
          isNetworkError(resetError.message)
            ? t(
                'login.error_network',
                'Connexion impossible : vérifiez votre réseau puis réessayez.'
              )
            : t('login.reset_error', 'Envoi impossible pour le moment. Réessayez.')
        );
        playHaptic('Error');
      } else {
        playHaptic('Success');
        setNotice(
          t(
            'login.reset_sent',
            'Si un compte existe pour cet email, un lien de réinitialisation a été envoyé.'
          )
        );
      }
    } catch (err) {
      setError(
        isNetworkError(err instanceof Error ? err.message : undefined)
          ? t('login.error_network', 'Connexion impossible : vérifiez votre réseau puis réessayez.')
          : unexpectedError()
      );
      playHaptic('Error');
    } finally {
      setResetting(false);
    }
  }

  async function handleMagicLink() {
    if (anyBusy) return;
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !isValidEmail(trimmedEmail)) {
      setFieldErrors({
        email: trimmedEmail
          ? t('login.error_email_invalid', 'Adresse email invalide.')
          : t('login.error_email_required', 'Entrez votre adresse email.'),
      });
      setError(null);
      playHaptic('Error');
      return;
    }
    setMagicBusy(true);
    setFieldErrors({});
    setError(null);
    setNotice(null);
    try {
      const result = await signInWithMagicLink(trimmedEmail);
      if (result.error) {
        setError(result.error);
        playHaptic('Error');
      } else {
        playHaptic('Success');
        setNotice(
          t(
            'login.magic_sent',
            'Si un compte existe pour cet email, un lien de connexion a été envoyé.'
          )
        );
      }
    } catch (err) {
      setError(
        isNetworkError(err instanceof Error ? err.message : undefined)
          ? t('login.error_network', 'Connexion impossible : vérifiez votre réseau puis réessayez.')
          : unexpectedError()
      );
      playHaptic('Error');
    } finally {
      setMagicBusy(false);
    }
  }

  async function handleOAuth(provider: 'google' | 'apple') {
    if (anyBusy) return;
    setOauthBusy(provider);
    setFieldErrors({});
    setError(null);
    setNotice(null);
    try {
      const result = await signInWithOAuth(provider);
      if (result.error) {
        setError(result.error);
        playHaptic('Error');
      } else {
        playHaptic('Success');
      }
    } catch (err) {
      setError(
        isNetworkError(err instanceof Error ? err.message : undefined)
          ? t('login.error_network', 'Connexion impossible : vérifiez votre réseau puis réessayez.')
          : unexpectedError()
      );
      playHaptic('Error');
    } finally {
      setOauthBusy(null);
    }
  }

  async function handleSubmit() {
    if (anyBusy) return;
    const nextErrors = validateFields();
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setError(t('login.error_fix_fields', 'Vérifiez les champs signalés puis réessayez.'));
      setNotice(null);
      playHaptic('Error');
      return;
    }
    setSubmitting(true);
    setError(null);
    setNotice(null);

    try {
      const trimmedEmail = email.trim();
      const result = isSignup
        ? await signUp(trimmedEmail, password, fullName.trim())
        : await signIn(trimmedEmail, password);

      if (result.error) {
        setError(result.error);
        playHaptic('Error');
      } else if (result.needsConfirmation) {
        playHaptic('Success');
        setNotice(
          t(
            'login.confirm_email',
            'Un email de confirmation vous a été envoyé. Vérifiez votre boîte mail.'
          )
        );
      } else {
        playHaptic('Success');
      }
    } catch (err) {
      setError(
        isNetworkError(err instanceof Error ? err.message : undefined)
          ? t('login.error_network', 'Connexion impossible : vérifiez votre réseau puis réessayez.')
          : unexpectedError()
      );
      playHaptic('Error');
    } finally {
      setSubmitting(false);
    }
  }

  const PasswordIcon = showPassword ? EyeOff : Eye;
  const passwordToggle = (
    <Pressable
      onPress={() => {
        playHaptic('Selection');
        setShowPassword((current) => !current);
      }}
      hitSlop={10}
      style={styles.passwordToggle}
      accessibilityRole="button"
      accessibilityLabel={
        showPassword
          ? t('login.hide_password', 'Masquer le mot de passe')
          : t('login.show_password', 'Afficher le mot de passe')
      }
    >
      <PasswordIcon size={16} color={palette.primary} strokeWidth={2} />
      <NativeText variant="caption" tone="brand">
        {showPassword
          ? t('login.hide_password_short', 'Masquer')
          : t('login.show_password_short', 'Afficher')}
      </NativeText>
    </Pressable>
  );

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <NativeKeyboardAwareScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.screen,
          {
            paddingTop: Math.max(insets.top, 24) + Spacing.three,
            paddingBottom: Math.max(insets.bottom, 24) + Spacing.three,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
      >
        <View style={styles.centered}>
          <View style={styles.header}>
            <View
              style={[
                styles.brandMark,
                { backgroundColor: palette.primarySoft, borderColor: palette.border },
              ]}
            >
              <LogoSymbol size={32} color={palette.primary} />
            </View>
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
                onChangeText={(value) => updateField('fullName', value, setFullName)}
                placeholder={t('login.placeholder_name', 'Jean Dupont')}
                autoComplete="name"
                textContentType="name"
                editable={!anyBusy}
                error={fieldErrors.fullName ?? null}
                accessibilityLabel={t('login.label_name', 'Nom complet')}
              />
            ) : null}

            <NativeTextField
              label={t('login.label_email', 'Adresse email')}
              value={email}
              onChangeText={(value) => updateField('email', value, setEmail)}
              placeholder={t('login.placeholder_email', 'vous@exemple.fr')}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              keyboardType="email-address"
              textContentType="emailAddress"
              editable={!anyBusy}
              error={fieldErrors.email ?? null}
              accessibilityLabel={t('login.label_email', 'Adresse email')}
            />

            <NativeTextField
              label={t('login.label_password', 'Mot de passe')}
              value={password}
              onChangeText={(value) => updateField('password', value, setPassword)}
              placeholder={t('login.placeholder_password', '••••••••')}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete={isSignup ? 'new-password' : 'password'}
              textContentType={isSignup ? 'newPassword' : 'password'}
              editable={!anyBusy}
              error={fieldErrors.password ?? null}
              description={
                isSignup
                  ? t('login.password_hint', 'Au moins {count} caractères.', {
                      count: String(MIN_SIGNUP_PASSWORD_LENGTH),
                    })
                  : undefined
              }
              accessibilityLabel={t('login.label_password', 'Mot de passe')}
              rightSlot={passwordToggle}
              onSubmitEditing={() => void handleSubmit()}
              returnKeyType="done"
            />

            {!isSignup ? (
              <NativeButton
                label={t('login.forgot_password', 'Mot de passe oublié ?')}
                onPress={() => void handleForgotPassword()}
                loading={resetting}
                disabled={anyBusy && !resetting}
                variant="ghost"
                size="sm"
                style={styles.forgot}
                accessibilityLabel={t('login.forgot_password', 'Mot de passe oublié ?')}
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
              disabled={anyBusy && !submitting}
              variant="primary"
              size="md"
              fullWidth
              style={styles.submit}
              accessibilityLabel={
                isSignup
                  ? t('login.button_signup', "S'inscrire")
                  : t('login.button_login', 'Se connecter')
              }
            />

            {!isSignup ? (
              <NativeButton
                label={t('login.magic_button', 'Recevoir un lien de connexion')}
                onPress={() => void handleMagicLink()}
                loading={magicBusy}
                disabled={anyBusy && !magicBusy}
                variant="outline"
                size="md"
                fullWidth
                accessibilityLabel={t('login.magic_button', 'Recevoir un lien de connexion')}
              />
            ) : null}

            <View style={styles.dividerRow}>
              <View style={[styles.dividerLine, { backgroundColor: palette.border }]} />
              <NativeText variant="caption" tone="secondary">
                {t('login.or', 'ou')}
              </NativeText>
              <View style={[styles.dividerLine, { backgroundColor: palette.border }]} />
            </View>

            <NativeButton
              label={t('login.oauth_google', 'Continuer avec Google')}
              onPress={() => void handleOAuth('google')}
              loading={oauthBusy === 'google'}
              disabled={anyBusy && oauthBusy !== 'google'}
              variant="outline"
              size="md"
              fullWidth
              accessibilityLabel={t('login.oauth_google', 'Continuer avec Google')}
            />
            <NativeButton
              label={t('login.oauth_apple', 'Continuer avec Apple')}
              onPress={() => void handleOAuth('apple')}
              loading={oauthBusy === 'apple'}
              disabled={anyBusy && oauthBusy !== 'apple'}
              variant="outline"
              size="md"
              fullWidth
              accessibilityLabel={t('login.oauth_apple', 'Continuer avec Apple')}
            />

            {isSignup ? (
              <View style={styles.legalBlock}>
                <NativeText variant="caption" tone="secondary" align="center">
                  {t('login.terms_prefix', 'En créant un compte, vous acceptez les')}
                </NativeText>
                <View style={styles.legalLinks}>
                  <Pressable
                    onPress={() => router.push('/legal')}
                    accessibilityRole="link"
                    accessibilityLabel={t(
                      'login.terms_link_a11y',
                      'Lire les Conditions générales d’utilisation'
                    )}
                  >
                    <NativeText variant="caption" tone="brand" style={styles.legalLink}>
                      {t('login.terms_link', 'Conditions générales d’utilisation')}
                    </NativeText>
                  </Pressable>
                  <NativeText variant="caption" tone="secondary">
                    {t('login.terms_and', 'et la')}
                  </NativeText>
                  <Pressable
                    onPress={() => router.push('/legal')}
                    accessibilityRole="link"
                    accessibilityLabel={t(
                      'login.privacy_link_a11y',
                      'Lire la Politique de confidentialité'
                    )}
                  >
                    <NativeText variant="caption" tone="brand" style={styles.legalLink}>
                      {t('login.privacy_link', 'Politique de confidentialité')}
                    </NativeText>
                  </Pressable>
                </View>
              </View>
            ) : null}

            <NativeButton
              label={
                isSignup
                  ? t('login.switch_login', 'Déjà un compte ? Se connecter')
                  : t('login.switch_signup', "Pas encore de compte ? S'inscrire")
              }
              onPress={() => switchMode(isSignup ? 'signin' : 'signup')}
              disabled={anyBusy}
              variant="ghost"
              size="sm"
              fullWidth
            />
          </NativeCard>
        </View>
      </NativeKeyboardAwareScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  brandMark: {
    width: 64,
    height: 64,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 8,
  },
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
  passwordToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  submit: {
    marginTop: Spacing.xs,
  },
  forgot: {
    alignSelf: 'flex-end',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  dividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  legalBlock: {
    gap: Spacing.xs,
    alignItems: 'center',
  },
  legalLinks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  legalLink: {
    textDecorationLine: 'underline',
  },
});
