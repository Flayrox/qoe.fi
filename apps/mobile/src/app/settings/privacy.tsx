// =====================================================================
// 🛡️ Route /settings/privacy — Confidentialité
// =====================================================================
// Parité web : visibilité du profil, mentions, invitations de collab,
// contenus sensibles, visibilité des likes, mots masqués, contrôles
// sociaux (utilisateurs bloqués / masqués).
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Scale, X } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  NativeButton,
  NativeFilterChip,
  NativeText,
  NativeTextField,
  useNativeTheme,
} from '@/components/ui';
import { Toast } from '@/components/ui/toast';
import { Spacing } from '@/constants/theme';
import {
  SettingsFootnote,
  SettingsLinkRow,
  SettingsRowSeparator,
  SettingsScreenShell,
  SettingsSection,
  SettingsSelectRow,
  SettingsToggleRow,
} from '@/features/settings/settings-ui';
import { setAnalyticsOptOut } from '@/lib/analytics';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

export default function PrivacySettingsRoute() {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const [mutedInput, setMutedInput] = useState('');
  const [wordsBusy, setWordsBusy] = useState(false);

  const { data: settings } = useQuery({
    queryKey: ['settings', 'user-settings'],
    queryFn: async () => {
      const res = await apiClient.getUserSettings();
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    staleTime: 60_000,
  });

  const { data: mutedWords } = useQuery({
    queryKey: ['settings', 'muted-words'],
    queryFn: async () => {
      const res = await apiClient.getMutedWords();
      if (!res.ok) throw new Error(res.error);
      return res.data.words;
    },
    staleTime: 60_000,
  });

  const { data: consent } = useQuery({
    queryKey: ['settings', 'consent'],
    queryFn: async () => {
      const res = await apiClient.getConsentPreferences();
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    staleTime: 60_000,
  });

  const { data: followRequests } = useQuery({
    queryKey: ['settings', 'follow-requests'],
    queryFn: async () => {
      const res = await apiClient.getFollowRequests({ limit: 50 });
      if (!res.ok) throw new Error(res.error);
      return res.data.items;
    },
    staleTime: 30_000,
  });

  const { data: social } = useQuery({
    queryKey: ['settings', 'social-controls'],
    queryFn: async () => {
      const [blocked, muted] = await Promise.all([
        apiClient.getBlockedUsers(),
        apiClient.getMutedUsers(),
      ]);
      return {
        blocked: blocked.ok ? blocked.data.users : [],
        muted: muted.ok ? muted.data.users : [],
      };
    },
    staleTime: 60_000,
  });

  const patch = async (input: Record<string, unknown>) => {
    try {
      const res = await apiClient.updateUserSettings(input as never);
      if (!res.ok) throw new Error(res.error);
      await queryClient.invalidateQueries({ queryKey: ['settings', 'user-settings'] });
    } catch (err) {
      playHaptic('Error');
      Toast.show(
        err instanceof Error
          ? err.message
          : t('settings.save_error', 'Impossible d’enregistrer ce réglage'),
        'error'
      );
    }
  };

  const addMutedWord = async () => {
    const word = mutedInput.trim().toLowerCase();
    if (!word || wordsBusy) return;
    setWordsBusy(true);
    const res = await apiClient.toggleMutedWord(word);
    setWordsBusy(false);
    if (!res.ok) {
      playHaptic('Error');
      Toast.show(res.error, 'error');
      return;
    }
    playHaptic('Light');
    setMutedInput('');
    await queryClient.invalidateQueries({ queryKey: ['settings', 'muted-words'] });
  };

  const removeMutedWord = async (word: string) => {
    const res = await apiClient.toggleMutedWord(word);
    if (!res.ok) {
      playHaptic('Error');
      Toast.show(res.error, 'error');
      return;
    }
    playHaptic('Light');
    await queryClient.invalidateQueries({ queryKey: ['settings', 'muted-words'] });
  };

  const setAnalyticsConsent = async (next: boolean) => {
    // Refus local immédiat (aucun envoi ne part), puis décision serveur.
    await setAnalyticsOptOut(!next);
    const res = await apiClient.updateConsentPreferences({
      analytics: next,
      personalization: consent?.personalization ?? false,
      marketing: consent?.marketing ?? false,
      version: consent?.version || '1',
    });
    if (!res.ok) {
      playHaptic('Error');
      Toast.show(res.error, 'error');
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ['settings', 'consent'] });
  };

  const answerFollowRequest = async (requestId: string, accept: boolean) => {
    const res = accept
      ? await apiClient.acceptFollowRequest(requestId)
      : await apiClient.rejectFollowRequest(requestId);
    if (!res.ok) {
      playHaptic('Error');
      Toast.show(res.error, 'error');
      return;
    }
    playHaptic(accept ? 'Success' : 'Light');
    await queryClient.invalidateQueries({ queryKey: ['settings', 'follow-requests'] });
  };

  const toggleSocial = async (kind: 'blocked' | 'muted', userId: string) => {
    const res =
      kind === 'blocked'
        ? await apiClient.toggleBlockedUser(userId)
        : await apiClient.toggleMutedUser(userId);
    if (!res.ok) {
      playHaptic('Error');
      Toast.show(res.error, 'error');
      return;
    }
    playHaptic('Light');
    await queryClient.invalidateQueries({ queryKey: ['settings', 'social-controls'] });
  };

  const chipLabel = (u: { name: string | null; username: string | null }) =>
    u.name || u.username || '';

  return (
    <SettingsScreenShell
      title={t('settings.privacy', 'Confidentialité')}
      subtitle={t(
        'settings.privacy_subtitle',
        'Qui peut vous trouver, vous mentionner, vous inviter'
      )}
      keyboardAware
    >
      <SettingsSection title={t('settings.privacy_profile', 'Profil & interactions')}>
        <View>
          <SettingsSelectRow
            label={t('settings.profile_visibility', 'Visibilité du profil')}
            description={t(
              'settings.profile_visibility_desc',
              'Contrôle la visibilité de votre profil public'
            )}
            value={settings?.profileVisibility ?? 'PUBLIC'}
            options={[
              { value: 'PUBLIC', label: t('settings.visibility_public', 'Public') },
              {
                value: 'FOLLOWERS',
                label: t('settings.visibility_followers', 'Abonnés uniquement'),
              },
              { value: 'PRIVATE', label: t('settings.visibility_private', 'Privé') },
            ]}
            onChange={(value) => void patch({ profileVisibility: value })}
          />
          <SettingsRowSeparator />
          <SettingsToggleRow
            label={t('settings.allow_mentions', 'Autoriser les mentions')}
            description={t(
              'settings.allow_mentions_desc',
              'Les autres membres peuvent vous mentionner dans une pensée'
            )}
            value={settings?.allowMentions ?? true}
            onChange={(value) => void patch({ allowMentions: value })}
          />
          <SettingsRowSeparator />
          <SettingsToggleRow
            label={t('settings.allow_invites', 'Recevoir les invitations de collaboration')}
            description={t(
              'settings.allow_invites_desc',
              'Les auteurs peuvent vous proposer d’être cité dans un article'
            )}
            value={settings?.allowCollaborationInvites ?? true}
            onChange={(value) => void patch({ allowCollaborationInvites: value })}
          />
          <SettingsRowSeparator />
          <SettingsToggleRow
            label={t('settings.sensitive', 'Afficher les contenus sensibles')}
            description={t(
              'settings.sensitive_desc',
              'Contrôle l’affichage des avertissements de contenu'
            )}
            value={settings?.showSensitiveContent ?? false}
            onChange={(value) => void patch({ showSensitiveContent: value })}
          />
          <SettingsRowSeparator />
          <SettingsSelectRow
            label={t('settings.likes_visibility', 'Visibilité de mes likes')}
            description={t(
              'settings.likes_visibility_desc',
              'Apparaissez-vous dans les listes des personnes ayant aimé ?'
            )}
            value={settings?.likeVisibility ?? 'PUBLIC'}
            options={[
              { value: 'PUBLIC', label: t('settings.likes_public', 'Publique') },
              { value: 'PRIVATE', label: t('settings.likes_private', 'Privée') },
            ]}
            onChange={(value) => void patch({ likeVisibility: value })}
          />
        </View>
      </SettingsSection>

      <SettingsSection title={t('settings.analytics_section', 'Mesure d’audience')}>
        <View>
          <SettingsToggleRow
            label={t('settings.analytics_label', 'Statistiques anonymes')}
            description={t(
              'settings.analytics_desc',
              'Vues de pages et actions comptées sans cookie, sans donnée personnelle, avec un identifiant d’appareil anonyme. Vous pouvez refuser.'
            )}
            value={consent ? (consent.updatedAt ? consent.analytics : true) : true}
            onChange={(next) => void setAnalyticsConsent(next)}
          />
        </View>
        <SettingsFootnote>
          {t(
            'settings.analytics_footnote',
            'Le refus coupe aussitôt tout envoi de statistiques depuis cet appareil.'
          )}
        </SettingsFootnote>
      </SettingsSection>

      {followRequests && followRequests.length > 0 ? (
        <SettingsSection title={t('settings.follow_requests', 'Demandes d’abonnement')}>
          <View>
            {followRequests.map((request) => (
              <View key={request.requestId} style={styles.requestRow}>
                <View style={styles.requestText}>
                  <NativeText variant="bodyStrong" numberOfLines={1}>
                    {request.name || request.username || request.id}
                  </NativeText>
                  {request.username ? (
                    <NativeText variant="footnote" tone="secondary">
                      @{request.username}
                    </NativeText>
                  ) : null}
                </View>
                <View style={styles.requestActions}>
                  <NativeButton
                    label={t('settings.accept', 'Accepter')}
                    onPress={() => void answerFollowRequest(request.requestId, true)}
                    variant="primary"
                    size="sm"
                  />
                  <NativeButton
                    label={t('settings.reject', 'Refuser')}
                    onPress={() => void answerFollowRequest(request.requestId, false)}
                    variant="outline"
                    size="sm"
                  />
                </View>
              </View>
            ))}
          </View>
        </SettingsSection>
      ) : null}

      <SettingsSection title={t('settings.muted_words', 'Mots masqués')}>
        <View style={styles.mutedWrap}>
          <View style={styles.mutedInputRow}>
            <NativeTextField
              value={mutedInput}
              onChangeText={setMutedInput}
              placeholder={t('settings.muted_placeholder', 'Ajouter un mot à masquer')}
              accessibilityLabel={t('settings.muted_placeholder', 'Ajouter un mot à masquer')}
              autoCapitalize="none"
              autoCorrect={false}
              onSubmitEditing={() => void addMutedWord()}
              containerStyle={styles.flex}
            />
            <NativeButton
              label={t('common.add', 'Ajouter')}
              onPress={() => void addMutedWord()}
              disabled={!mutedInput.trim()}
              loading={wordsBusy}
              variant="primary"
              size="md"
            />
          </View>
          {mutedWords && mutedWords.length > 0 ? (
            <View style={styles.chips}>
              {mutedWords.map((word) => (
                <NativeFilterChip
                  key={word}
                  label={word}
                  selected={false}
                  icon={<X size={13} color={palette.textSecondary} strokeWidth={2.2} />}
                  onPress={() => void removeMutedWord(word)}
                  accessibilityLabel={t('settings.muted_remove_a11y', 'Retirer le mot {word}', {
                    word,
                  })}
                />
              ))}
            </View>
          ) : (
            <NativeText variant="footnote" tone="secondary">
              {t('settings.muted_empty', 'Aucun mot masqué pour le moment.')}
            </NativeText>
          )}
          <SettingsFootnote>
            {t(
              'settings.muted_footnote',
              'Le contenu contenant ces mots sera filtré de votre fil et de vos recommandations.'
            )}
          </SettingsFootnote>
        </View>
      </SettingsSection>

      <SettingsSection title={t('settings.moderation_section', 'Modération')}>
        <View>
          <SettingsLinkRow
            icon={Scale}
            label={t('settings.appeals', 'Recours de modération')}
            description={t('settings.appeals_desc', 'Contester une mesure et suivre vos dossiers')}
            onPress={() => router.push('/settings/appeals')}
          />
        </View>
      </SettingsSection>

      <SettingsSection title={t('settings.social_controls', 'Contrôles sociaux')}>
        <View>
          <View style={styles.socialRow}>
            <NativeText variant="footnoteStrong">
              {t('settings.blocked_users', 'Utilisateurs bloqués')}
            </NativeText>
            <NativeText variant="footnote" tone="secondary" tabularNums>
              {social?.blocked.length ?? 0}
            </NativeText>
          </View>
          {social && social.blocked.length > 0 ? (
            <View style={styles.chipsPad}>
              {social.blocked.map((user) => (
                <NativeFilterChip
                  key={`b-${user.id}`}
                  label={chipLabel(user)}
                  selected={false}
                  icon={<X size={13} color={palette.destructive} strokeWidth={2.2} />}
                  onPress={() => void toggleSocial('blocked', user.id)}
                />
              ))}
            </View>
          ) : null}
          <SettingsRowSeparator />
          <View style={styles.socialRow}>
            <NativeText variant="footnoteStrong">
              {t('settings.muted_users', 'Utilisateurs masqués')}
            </NativeText>
            <NativeText variant="footnote" tone="secondary" tabularNums>
              {social?.muted.length ?? 0}
            </NativeText>
          </View>
          {social && social.muted.length > 0 ? (
            <View style={styles.chipsPad}>
              {social.muted.map((user) => (
                <NativeFilterChip
                  key={`m-${user.id}`}
                  label={chipLabel(user)}
                  selected={false}
                  icon={<X size={13} color={palette.textSecondary} strokeWidth={2.2} />}
                  onPress={() => void toggleSocial('muted', user.id)}
                />
              ))}
            </View>
          ) : null}
        </View>
      </SettingsSection>
    </SettingsScreenShell>
  );
}

const styles = StyleSheet.create({
  mutedWrap: {
    padding: Spacing.three,
    gap: Spacing.three,
  },
  flex: { flex: 1 },
  mutedInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chipsPad: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.three,
  },
  socialRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingVertical: 12,
  },
  requestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: 12,
  },
  requestText: {
    flex: 1,
    minWidth: 0,
  },
  requestActions: {
    flexDirection: 'row',
    gap: Spacing.one,
  },
});
