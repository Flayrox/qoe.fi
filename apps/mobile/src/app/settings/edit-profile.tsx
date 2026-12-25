// =====================================================================
// ✏️ Route /settings/edit-profile — Édition du profil lecteur
// =====================================================================
// Parité EditProfileModal web : nom, username, bio (heroText),
// localisation (onboardingText), pronoms, avatar (logoUrl, upload),
// bannière (headerImageUrl, upload). Écrit via PATCH /v1/me/profile +
// PATCH /v1/settings/profile (publication personnelle) — contract Go.
// =====================================================================

import { userKeys, feedKeys } from '@qoe/sdk/mobile';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  NativeButton,
  NativeCard,
  NativeScreen,
  NativeSpinner,
  NativeTextField,
  NativeText,
  useNativeTheme,
} from '@/components/ui';
import { Toast } from '@/components/ui/toast';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-provider';
import { useMe } from '@/hooks/use-me';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';
import { playHaptic } from '@/lib/haptics';
import { uploadProfileImage } from '@/lib/upload';

export default function EditProfileRoute() {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const { updateCurrentAccountMeta } = useAuth();
  const { data: me } = useMe();

  // Champs édition.
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [location, setLocation] = useState('');
  const [pronouns, setPronouns] = useState('');
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [headerImageUrl, setHeaderImageUrl] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<'avatar' | 'banner' | null>(null);

  // heroText/headerImageUrl vivent sur la publication : chargés depuis le profil public.
  const handle = me?.username || me?.publisherId || '';
  const { data: publicProfile } = useQuery({
    queryKey: userKeys.profile(handle || 'me'),
    queryFn: async () => {
      const res = await apiClient.getUserProfile(handle);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    enabled: !!handle,
    staleTime: 60_000,
  });

  // Hydrate une seule fois quand les données arrivent.
  useEffect(() => {
    if (hydrated || !me) return;
    setName(me.name ?? '');
    setUsername(me.username ?? '');
    setLocation(me.onboardingText ?? '');
    setLogoUrl(me.logoUrl ?? null);
    setHydrated(true);
  }, [me, hydrated]);

  useEffect(() => {
    if (!publicProfile) return;
    setBio(publicProfile.heroText ?? '');
    setHeaderImageUrl(publicProfile.headerImageUrl ?? null);
    setPronouns(publicProfile.pronouns ?? '');
  }, [publicProfile]);

  const pickImage = async (kind: 'avatar' | 'banner') => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: kind === 'avatar' ? [1, 1] : [21, 9],
      quality: 0.85,
    });
    if (result.canceled || !result.assets?.[0] || !me?.id) return;

    setUploading(kind);
    try {
      const asset = result.assets[0];
      const url = await uploadProfileImage(
        {
          uri: asset.uri,
          mimeType: asset.mimeType,
          fileSize: asset.fileSize,
          width: asset.width,
          height: asset.height,
        },
        kind === 'avatar' ? 'avatars' : 'banners'
      );
      if (kind === 'avatar') setLogoUrl(url);
      else setHeaderImageUrl(url);
      playHaptic('Success');
    } catch (err) {
      playHaptic('Heavy');
      Toast.show(
        err instanceof Error
          ? err.message
          : t('profile.edit_error', "Échec de l'upload de l'image"),
        'error'
      );
    } finally {
      setUploading(null);
    }
  };

  const save = async () => {
    if (!name.trim()) {
      Toast.show(t('profile.edit_name_required', 'Le nom est requis'), 'error');
      return;
    }
    setSaving(true);
    try {
      // Profil lecteur : PATCH /v1/me/profile (champs ignorés si identiques/vides).
      const profileRes = await apiClient.updateMyProfile({
        name: name.trim(),
        username: username.trim().toLowerCase().replace(/^@/, ''),
        onboardingText: location.trim() || null,
        logoUrl: logoUrl,
        pronouns: pronouns.trim() || null,
      });
      if (!profileRes.ok) throw new Error(profileRes.error);

      // Publication personnelle : PATCH /v1/settings/profile (bio + bannière).
      if (me?.publisherId) {
        const pubRes = await apiClient.updatePublisherProfile(me.publisherId, {
          heroText: bio.trim(),
          headerImageUrl: headerImageUrl ?? null,
        });
        if (!pubRes.ok) throw new Error(pubRes.error);
      }

      await queryClient.invalidateQueries({ queryKey: ['me'] });
      await queryClient.invalidateQueries({ queryKey: userKeys.all });
      await queryClient.invalidateQueries({ queryKey: feedKeys.all });
      updateCurrentAccountMeta({
        name: name.trim(),
        username: username.trim(),
        avatarUrl: logoUrl,
      });

      playHaptic('Success');
      Toast.show(t('profile.edit_saved', 'Profil mis à jour'), 'success');
      router.back();
    } catch (err) {
      playHaptic('Heavy');
      Toast.show(
        err instanceof Error
          ? err.message
          : t('profile.edit_error', 'Erreur lors de la mise à jour'),
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <CustomSubHeader
        title={t('settings.edit_profile', 'Modifier le profil')}
        rightComponent={
          <NativeButton
            label={t('common.save', 'Enregistrer')}
            onPress={() => void save()}
            loading={saving}
            variant="primary"
            size="sm"
          />
        }
      />

      <NativeScreen
        scroll
        edges={['bottom']}
        contentContainerStyle={styles.scroll}
        scrollProps={{ keyboardShouldPersistTaps: 'handled' }}
      >
        {/* ─── Bannière ─── */}
        <NativeCard variant="plain" padding="none" style={styles.bannerWrap}>
          <Pressable onPress={() => void pickImage('banner')} style={styles.bannerPress}>
            {headerImageUrl ? (
              <Image source={{ uri: headerImageUrl }} style={styles.banner} contentFit="cover" />
            ) : (
              <View style={[styles.banner, { backgroundColor: palette.backgroundSelected }]} />
            )}
            <View style={[styles.bannerOverlay, { backgroundColor: palette.overlay }]}>
              {uploading === 'banner' ? (
                <NativeSpinner color={palette.onPrimary} />
              ) : (
                <NativeText variant="footnoteStrong" tone="onPrimary" style={styles.overlayText}>
                  {t('profile.edit_banner', 'Changer la bannière')}
                </NativeText>
              )}
            </View>
          </Pressable>
        </NativeCard>

        {/* ─── Avatar ─── */}
        <View style={styles.avatarRow}>
          <Pressable onPress={() => void pickImage('avatar')} style={styles.avatarWrap}>
            {logoUrl ? (
              <Image
                source={{ uri: logoUrl }}
                style={[styles.avatar, { borderColor: palette.card }]}
                contentFit="cover"
              />
            ) : (
              <View
                style={[
                  styles.avatar,
                  { backgroundColor: palette.backgroundSelected, borderColor: palette.card },
                ]}
              />
            )}
            <View
              style={[
                styles.avatarBadge,
                { backgroundColor: palette.primary, borderColor: palette.card },
              ]}
            >
              {uploading === 'avatar' ? (
                <NativeSpinner size="small" color={palette.onPrimary} />
              ) : (
                <NativeText variant="footnote" scale={false} tone="onPrimary">
                  📷
                </NativeText>
              )}
            </View>
          </Pressable>
        </View>

        {/* ─── Champs ─── */}
        <View style={styles.form}>
          <NativeTextField
            label={t('profile.edit_name', 'Nom complet')}
            value={name}
            onChangeText={setName}
            placeholder={t('profile.edit_name_placeholder', 'Votre nom')}
            autoComplete="name"
            textContentType="name"
          />

          <NativeTextField
            label={t('profile.edit_username', "Nom d'utilisateur")}
            value={username}
            onChangeText={setUsername}
            placeholder="@vous"
            autoCapitalize="none"
            autoCorrect={false}
            description={t(
              'profile.edit_username_hint',
              '3 à 24 caractères : minuscules, chiffres, _ ou .'
            )}
          />

          <NativeTextField
            label={t('profile.edit_bio', 'Bio / Présentation')}
            value={bio}
            onChangeText={setBio}
            placeholder={t('profile.edit_bio_placeholder', 'Décrivez-vous en quelques mots…')}
            multiline
            numberOfLines={4}
          />

          <NativeTextField
            label={t('profile.edit_location', 'Localisation / Ville')}
            value={location}
            maxLength={30}
            onChangeText={setLocation}
            placeholder={t('profile.edit_location_placeholder', 'Paris, France')}
          />

          <NativeTextField
            label={t('profile.edit_pronouns', 'Pronoms')}
            value={pronouns}
            onChangeText={setPronouns}
            placeholder="il/elle · they/them …"
          />
        </View>
      </NativeScreen>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: {
    paddingBottom: Spacing.six,
    paddingHorizontal: Spacing.three,
    paddingTop: 115,
    gap: Spacing.lg,
  },
  bannerWrap: {
    marginTop: Spacing.sm,
  },
  bannerPress: {
    overflow: 'hidden',
  },
  banner: {
    width: '100%',
    height: 150,
  },
  bannerOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlayText: {
    textShadowColor: 'rgba(0,0,0,0.4)',
    textShadowRadius: 6,
  },
  avatarRow: {
    alignItems: 'center',
    marginTop: -44,
  },
  avatarWrap: {
    borderRadius: 99,
  },
  avatar: {
    width: 88,
    height: 88,
    borderRadius: 44,
    borderWidth: 3,
  },
  avatarBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
  },
  form: {
    gap: Spacing.md,
  },
});
