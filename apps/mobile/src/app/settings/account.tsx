// =====================================================================
// 🧑 Route /settings/account — Informations du compte + mot de passe
// =====================================================================
// Parité web : email, type de compte, membre depuis, identifiant,
// changement de mot de passe (supabase/Go), session actuelle + déconnexion.
// =====================================================================

import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ShieldCheck, UserPlus } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { getAccountRole } from '@qoe/config/roles';
import { formatDate } from '@qoe/formatters';
import { getI18n } from '@qoe/i18n/core';

import {
  NativeButton,
  NativeInlineMessage,
  NativeText,
  NativeTextField,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-provider';
import {
  SettingsActionRow,
  SettingsFootnote,
  SettingsLinkRow,
  SettingsRowSeparator,
  SettingsScreenShell,
  SettingsSection,
} from '@/features/settings/settings-ui';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

const roleLabel = (role: string): string => {
  const def = getAccountRole(role);
  return def ? t(def.i18nKey, def.label) : role;
};

export default function AccountSettingsRoute() {
  const { palette } = useNativeTheme();
  const locale = getI18n().locale || 'fr';
  const { session, signOut } = useAuth();
  const { data: me } = useQuery({
    queryKey: ['me', 'reader-profile'],
    queryFn: async () => {
      const res = await apiClient.getMe();
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    staleTime: 60_000,
  });

  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const email = me?.email ?? session?.user?.email ?? '';
  const createdAt = me?.createdAt
    ? new Date(me.createdAt)
    : session?.user?.created_at
      ? new Date(session.user.created_at)
      : null;

  const changePassword = async () => {
    if (next.length < 12) {
      playHaptic('Error');
      setMessage({
        type: 'err',
        text: t(
          'settings.password_min',
          'Le nouveau mot de passe doit contenir au moins 12 caractères.'
        ),
      });
      return;
    }
    if (next !== confirm) {
      playHaptic('Error');
      setMessage({
        type: 'err',
        text: t('settings.password_mismatch', 'Les mots de passe ne correspondent pas.'),
      });
      return;
    }
    setBusy(true);
    setMessage(null);
    const res = await apiClient.changePassword(current, next);
    setBusy(false);
    if (!res.ok) {
      playHaptic('Error');
      setMessage({ type: 'err', text: res.error });
      return;
    }
    playHaptic('Success');
    setCurrent('');
    setNext('');
    setConfirm('');
    setMessage({ type: 'ok', text: t('settings.password_updated', 'Mot de passe mis à jour.') });
  };

  return (
    <SettingsScreenShell title={t('settings.account', 'Compte')} keyboardAware>
      <SettingsSection title={t('settings.account_info', 'Informations')}>
        <View style={styles.infoGrid}>
          <View style={[styles.infoField, { backgroundColor: palette.surfaceElevated }]}>
            <NativeText variant="micro" tone="secondary" style={styles.infoLabel}>
              {t('settings.email', 'Adresse email')}
            </NativeText>
            <NativeText variant="footnoteStrong" numberOfLines={1}>
              {email}
            </NativeText>
          </View>
          <View style={[styles.infoField, { backgroundColor: palette.surfaceElevated }]}>
            <NativeText variant="micro" tone="secondary" style={styles.infoLabel}>
              {t('settings.account_type', 'Type de compte')}
            </NativeText>
            <NativeText variant="footnoteStrong" numberOfLines={1}>
              {me?.role ? roleLabel(me.role) : '—'}
            </NativeText>
          </View>
          <View style={[styles.infoField, { backgroundColor: palette.surfaceElevated }]}>
            <NativeText variant="micro" tone="secondary" style={styles.infoLabel}>
              {t('settings.member_since', 'Membre depuis')}
            </NativeText>
            <NativeText variant="footnoteStrong" numberOfLines={1}>
              {createdAt
                ? formatDate(createdAt, { day: 'numeric', month: 'long', year: 'numeric' }, locale)
                : '—'}
            </NativeText>
          </View>
          <View style={[styles.infoField, { backgroundColor: palette.surfaceElevated }]}>
            <NativeText variant="micro" tone="secondary" style={styles.infoLabel}>
              {t('settings.identifier', 'Identifiant')}
            </NativeText>
            <NativeText variant="footnoteStrong" numberOfLines={1}>
              {me?.id ? `${me.id.slice(0, 12)}…` : '—'}
            </NativeText>
          </View>
        </View>
      </SettingsSection>

      <SettingsSection title={t('settings.password', 'Mot de passe')}>
        <View style={styles.passwordBlock}>
          <NativeTextField
            label={t('settings.current_password', 'Mot de passe actuel')}
            value={current}
            onChangeText={setCurrent}
            placeholder="••••••••"
            secureTextEntry
            autoComplete="password"
            textContentType="password"
          />
          <NativeTextField
            label={t('settings.new_password', 'Nouveau mot de passe')}
            value={next}
            onChangeText={setNext}
            placeholder={t('settings.password_placeholder', '12 caractères minimum')}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
          />
          <NativeTextField
            label={t('settings.confirm_password', 'Confirmer le mot de passe')}
            value={confirm}
            onChangeText={setConfirm}
            placeholder="••••••••"
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            onSubmitEditing={() => void changePassword()}
          />
          {message ? (
            <NativeInlineMessage
              message={message.text}
              tone={message.type === 'ok' ? 'success' : 'danger'}
            />
          ) : null}
          <NativeButton
            label={
              busy
                ? t('settings.saving', 'Enregistrement…')
                : t('settings.change_password', 'Changer le mot de passe')
            }
            onPress={() => void changePassword()}
            loading={busy}
            variant="primary"
            size="md"
            fullWidth
          />
        </View>
      </SettingsSection>

      <SettingsSection title={t('settings.session', 'Session')}>
        <View>
          <SettingsLinkRow
            icon={UserPlus}
            label={t('settings.manage_accounts', 'Gérer les comptes')}
            description={t(
              'settings.manage_accounts_desc',
              'Basculer, ajouter ou retirer un compte'
            )}
            onPress={() => router.push('/settings/accounts')}
          />
          <SettingsRowSeparator />
          <SettingsLinkRow
            icon={ShieldCheck}
            label={t('settings.security', 'Sécurité')}
            description={t('settings.security_desc', '2FA, sessions, fournisseurs connectés')}
            onPress={() => router.push('/settings/security')}
          />
          <SettingsRowSeparator />
          <SettingsActionRow
            label={t('auth.sign_out', 'Se déconnecter')}
            destructive
            onPress={() => void signOut()}
          />
        </View>
        <SettingsFootnote>
          {t('settings.session_footnote', 'Connecté avec {email}', { email })}
        </SettingsFootnote>
      </SettingsSection>
    </SettingsScreenShell>
  );
}

const styles = StyleSheet.create({
  infoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
    padding: Spacing.three,
  },
  infoField: {
    flexGrow: 1,
    flexBasis: '45%',
    borderRadius: 12,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    gap: 2,
  },
  infoLabel: {
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  passwordBlock: {
    padding: Spacing.three,
    gap: Spacing.three,
  },
});
