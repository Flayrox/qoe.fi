// =====================================================================
// ✏️ Route /settings/edit-profile — Édition du profil lecteur
// =====================================================================
// Parité EditProfileModal web : nom, username, bio (heroText),
// localisation (onboardingText), pronoms, avatar (logoUrl, upload),
// bannière (headerImageUrl, upload). Clavier géré par
// `NativeKeyboardAwareScrollView`, safe-area dynamique, 100 % Lucide.
// =====================================================================

import { feedKeys, userKeys } from '@qoe/sdk/mobile';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { Camera } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  NativeAvatar,
  NativeButton,
  NativeCard,
  NativeSpinner,
  NativeText,
  NativeTextField,
  useNativeTheme,
} from '@/components/ui';
import { NativeKeyboardAwareScrollView } from '@/components/ui/keyboard';
import { Toast } from '@/components/ui/toast';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-provider';
import { SUB_HEADER_OFFSET } from '@/features/settings/settings-ui';
import { useMe } from '@/hooks/use-me';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { uploadProfileImage } from '@/lib/upload';

export default function EditProfileRoute() {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { updateCurrentAccountMeta } = useAuth();
  const { data: me } = useMe();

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

  const handle = me?.username || me?.publisherId || '';
  const { data: publicProfile } = useQuery({
    queryKey: userKeys.profile(handle || 'me'),
    queryFn: async () => {
      const res = await apiClient.getUserProfile(handle);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    enabled: Boolean(handle),
    staleTime: 60_000,
  });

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
      playHaptic('Error');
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
      playHaptic('Warning');
      Toast.show(t('profile.edit_name_required', 'Le nom est requis'), 'error');
      return;
    }
    setSaving(true);
    try {
      const profileRes = await apiClient.updateMyProfile({
        name: name.trim(),
        username: username.trim().toLowerCase().replace(/^@/, ''),
        onboardingText: location.trim() || null,
        logoUrl,
        pronouns: pronouns.trim() || null,
      });
      if (!profileRes.ok) throw new Error(profileRes.error);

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
      playHaptic('Error');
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

      <NativeKeyboardAwareScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.scroll,
          {
            paddingTop: insets.top + SUB_HEADER_OFFSET,
            paddingBottom: Math.max(insets.bottom, 16) + 48,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
      >
        <NativeCard variant="plain" padding="none" style={styles.bannerWrap}>
          <Pressable
            onPress={() => void pickImage('banner')}
            style={styles.bannerPress}
            accessibilityRole="button"
            accessibilityLabel={t('profile.edit_banner', 'Changer la bannière')}
          >
            {headerImageUrl ? (
              <Image source={{ uri: headerImageUrl }} style={styles.banner} contentFit="cover" />
            ) : (
              <View style={[styles.banner, { backgroundColor: palette.surfaceElevated }]} />
            )}
            <View style={[styles.bannerOverlay, { backgroundColor: palette.mediaScrim }]}>
              {uploading === 'banner' ? (
                <NativeSpinner color={palette.onMedia} />
              ) : (
                <View style={[styles.bannerPill, { backgroundColor: palette.overlay }]}>
                  <Camera size={15} color={palette.onMedia} strokeWidth={2} />
                  <NativeText variant="footnoteStrong" tone="onMedia">
                    {t('profile.edit_banner', 'Changer la bannière')}
                  </NativeText>
                </View>
              )}
            </View>
          </Pressable>
        </NativeCard>

        <View style={styles.avatarRow}>
          <Pressable
            onPress={() => void pickImage('avatar')}
            style={styles.avatarPress}
            accessibilityRole="button"
            accessibilityLabel={t('profile.edit_avatar', 'Changer la photo de profil')}
          >
            <NativeAvatar
              user={{
                id: me?.id,
                name: name || me?.name,
                username: username || me?.username,
                logoUrl,
              }}
              size="profile"
              cutoutColor={palette.background}
              cutoutWidth={3.5}
            />
            <View
              style={[
                styles.avatarBadge,
                { backgroundColor: palette.primary, borderColor: palette.background },
              ]}
            >
              {uploading === 'avatar' ? (
                <NativeSpinner size="small" color={palette.onPrimary} />
              ) : (
                <Camera size={15} color={palette.onPrimary} strokeWidth={2.2} />
              )}
            </View>
          </Pressable>
        </View>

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
      </NativeKeyboardAwareScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: {
    paddingHorizontal: Spacing.three,
    gap: Spacing.lg,
  },
  bannerWrap: {
    marginTop: Spacing.sm,
    borderRadius: 16,
    overflow: 'hidden',
  },
  bannerPress: {
    overflow: 'hidden',
    borderRadius: 16,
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
  bannerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  avatarRow: {
    alignItems: 'center',
    marginTop: -46,
  },
  avatarPress: {
    position: 'relative',
  },
  avatarBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
  },
  form: {
    gap: Spacing.md,
  },
});
