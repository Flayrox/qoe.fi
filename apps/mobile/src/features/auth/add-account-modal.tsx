import { router } from 'expo-router';
import { Eye, EyeOff, X } from 'lucide-react-native';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  NativeButton,
  NativeCard,
  NativeIconButton,
  NativeInlineMessage,
  NativePageHeader,
  NativeText,
  NativeTextField,
  useNativeTheme,
} from '@/components/ui';
import { NativeKeyboardAwareScrollView } from '@/components/ui/keyboard';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-provider';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

interface AddAccountModalProps {
  visible: boolean;
  onClose: () => void;
  initialMode?: 'signin' | 'signup';
}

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

export function AddAccountModal({
  visible,
  onClose,
  initialMode = 'signin',
}: AddAccountModalProps) {
  const { signInSecondary, signUp } = useAuth();
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();

  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isSignup = mode === 'signup';

  function resetForm() {
    setFullName('');
    setEmail('');
    setPassword('');
    setShowPassword(false);
    setFieldErrors({});
    setError(null);
    setNotice(null);
    setSubmitting(false);
  }

  function handleClose() {
    if (submitting) return;
    resetForm();
    onClose();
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

  async function handleSubmit() {
    if (submitting) return;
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

    let shouldClose = false;
    try {
      const trimmedEmail = email.trim();
      const result = isSignup
        ? await signUp(trimmedEmail, password, fullName.trim())
        : await signInSecondary(trimmedEmail, password);

      if (result.error) {
        playHaptic('Error');
        setError(result.error);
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
        shouldClose = true;
      }
    } catch (err) {
      playHaptic('Error');
      setError(
        isNetworkError(err instanceof Error ? err.message : undefined)
          ? t('login.error_network', 'Connexion impossible : vérifiez votre réseau puis réessayez.')
          : t('login.error_unexpected', 'Une erreur est survenue. Réessayez.')
      );
    } finally {
      setSubmitting(false);
    }
    if (shouldClose) handleClose();
  }

  function switchMode() {
    if (submitting) return;
    playHaptic('Selection');
    setMode(isSignup ? 'signin' : 'signup');
    setFieldErrors({});
    setError(null);
    setNotice(null);
    setShowPassword(false);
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
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={handleClose}
    >
      <View style={[styles.container, { backgroundColor: palette.background }]}>
        <NativeKeyboardAwareScrollView
          style={styles.container}
          contentContainerStyle={[
            styles.screen,
            {
              paddingTop: Math.max(insets.top, 12),
              paddingBottom: Math.max(insets.bottom, 20),
            },
          ]}
          keyboardShouldPersistTaps="handled"
          bottomOffset={24}
        >
          <NativePageHeader
            title={
              isSignup
                ? t('account.create_new', 'Créer un nouveau compte')
                : t('account.add_existing', 'Ajouter un compte existant')
            }
            right={
              <NativeIconButton
                onPress={handleClose}
                accessibilityLabel={t('common.close', 'Fermer')}
                variant="filled"
                size="sm"
                icon={<X size={18} color={palette.text} strokeWidth={2} />}
              />
            }
          />

          <View style={styles.body}>
            <NativeCard variant="outlined" padding="md" style={styles.form}>
              {isSignup ? (
                <NativeTextField
                  label={t('login.label_name', 'Nom complet')}
                  value={fullName}
                  onChangeText={(value) => updateField('fullName', value, setFullName)}
                  placeholder={t('login.placeholder_name', 'Jean Dupont')}
                  autoComplete="name"
                  textContentType="name"
                  editable={!submitting}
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
                editable={!submitting}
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
                editable={!submitting}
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
                disabled={submitting}
                variant="primary"
                size="md"
                fullWidth
                accessibilityLabel={
                  isSignup
                    ? t('login.button_signup', "S'inscrire")
                    : t('login.button_login', 'Se connecter')
                }
              />

              {isSignup ? (
                <View style={styles.legalBlock}>
                  <NativeText variant="caption" tone="secondary" align="center">
                    {t('login.terms_prefix', 'En créant un compte, vous acceptez les')}
                  </NativeText>
                  <View style={styles.legalLinks}>
                    <Pressable
                      onPress={() => {
                        if (submitting) return;
                        handleClose();
                        router.push('/legal');
                      }}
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
                      onPress={() => {
                        if (submitting) return;
                        handleClose();
                        router.push('/legal');
                      }}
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
                onPress={switchMode}
                disabled={submitting}
                variant="ghost"
                size="sm"
                fullWidth
              />
            </NativeCard>
          </View>
        </NativeKeyboardAwareScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  screen: {
    flexGrow: 1,
  },
  body: {
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.lg,
  },
  form: {
    gap: Spacing.md,
  },
  passwordToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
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
