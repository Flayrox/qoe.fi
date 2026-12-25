import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SymbolView } from 'expo-symbols';

import {
  NativeCard,
  NativeIconButton,
  NativeInlineMessage,
  NativePageHeader,
  NativeButton,
  NativeScreen,
  NativeText,
  NativeTextField,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-provider';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

interface AddAccountModalProps {
  visible: boolean;
  onClose: () => void;
  initialMode?: 'signin' | 'signup';
}

export function AddAccountModal({
  visible,
  onClose,
  initialMode = 'signin',
}: AddAccountModalProps) {
  const { signInSecondary, signUp } = useAuth();
  const { palette } = useNativeTheme();

  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isSignup = mode === 'signup';

  function resetForm() {
    setFullName('');
    setEmail('');
    setPassword('');
    setError(null);
    setNotice(null);
  }

  function handleClose() {
    resetForm();
    onClose();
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
      : await signInSecondary(email.trim(), password);

    if (result.error) {
      playHaptic('Heavy');
      setError(result.error);
      setSubmitting(false);
    } else if (result.needsConfirmation) {
      playHaptic('Success');
      setNotice(
        t(
          'login.confirm_email',
          'Un email de confirmation vous a été envoyé. Vérifiez votre boîte mail.'
        )
      );
      setSubmitting(false);
    } else {
      playHaptic('Success');
      setSubmitting(false);
      handleClose();
    }
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={handleClose}
    >
      <View style={[styles.container, { backgroundColor: palette.background }]}>
        <NativeScreen edges={['top', 'bottom']} contentContainerStyle={styles.screen}>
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
                icon={
                  <SymbolView
                    name={{ ios: 'xmark', android: 'close', web: 'close' }}
                    size={18}
                    tintColor={palette.text}
                    weight="medium"
                  />
                }
              />
            }
          />

          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.body}
          >
            <NativeCard variant="outlined" padding="md" style={styles.form}>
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
              />

              {isSignup ? (
                <View style={styles.legalBlock}>
                  <NativeText variant="caption" tone="secondary" align="center">
                    {t('login.terms_prefix', 'En créant un compte, vous acceptez les')}
                  </NativeText>
                  <View style={styles.legalLinks}>
                    <Pressable
                      onPress={() => {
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
                onPress={() => {
                  setMode(isSignup ? 'signin' : 'signup');
                  setError(null);
                  setNotice(null);
                }}
                variant="ghost"
                size="sm"
                fullWidth
              />
            </NativeCard>
          </KeyboardAvoidingView>
        </NativeScreen>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  screen: {
    flex: 1,
  },
  body: {
    flex: 1,
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.lg,
  },
  form: {
    gap: Spacing.md,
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
