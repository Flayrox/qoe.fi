// =====================================================================
// 🏢 StudioMediaCreateScreen — créer une publication média (v2)
// =====================================================================
// POST /v1/media { name, slug, bio?, logoUrl? }. Aperçu `NativeAvatar`,
// bloc synthèse `creatorSurface`/`creatorBorder`, retour natif unifié.
// =====================================================================

import { useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { router, type Href } from 'expo-router';
import { ImagePlus } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { StudioScreenShell } from './studio-shell';
import {
  NATIVE_RADII,
  NativeAvatar,
  NativeButton,
  NativeEmptyState,
  NativeInlineMessage,
  NativeLoadingState,
  NativeText,
  NativeTextField,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { uploadImage } from '@/lib/upload';

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function CreateMediaForm() {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const { refreshWorkspaces, selectWorkspace } = useStudioWorkspace();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [bio, setBio] = useState('');
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pickLogo = async () => {
    if (uploadingLogo || creating) return;
    setError(null);
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
    });
    if (result.canceled || !result.assets?.[0]) return;
    setUploadingLogo(true);
    try {
      const asset = result.assets[0];
      const url = await uploadImage(
        {
          uri: asset.uri,
          mimeType: asset.mimeType,
          fileSize: asset.fileSize,
          width: asset.width,
          height: asset.height,
        },
        'avatars'
      );
      setLogoUrl(url);
      playHaptic('Success');
      Toast.show(t('studio.media_create_logo_uploaded', 'Logo envoyé.'), 'success');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t('studio.media_create_logo_error', 'Envoi du logo impossible.')
      );
    } finally {
      setUploadingLogo(false);
    }
  };

  const submit = async () => {
    if (creating) return;
    const trimmedName = name.trim();
    const cleanSlug = slugify(slug || trimmedName);
    if (!trimmedName) {
      setError(t('studio.media_create_name_required', 'Le nom est requis.'));
      return;
    }
    if (!cleanSlug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cleanSlug)) {
      setError(
        t(
          'studio.media_create_slug_invalid',
          'L’identifiant doit contenir des lettres minuscules, chiffres et tirets.'
        )
      );
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const res = await apiClient.createMedia({
        name: trimmedName,
        slug: cleanSlug,
        bio: bio.trim() || undefined,
        logoUrl: logoUrl ?? undefined,
      });
      if (!res.ok) throw new Error(res.error);
      playHaptic('Success');
      await refreshWorkspaces();
      selectWorkspace(res.data.id);
      await queryClient.invalidateQueries({ queryKey: ['studio'] });
      Toast.show(t('studio.media_create_success', 'Publication média créée.'), 'success');
      router.replace('/studio' as Href);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('studio.media_create_error', 'Création impossible.')
      );
    } finally {
      setCreating(false);
    }
  };

  const busy = creating || uploadingLogo;

  return (
    <>
      <View
        style={[
          styles.previewCard,
          { backgroundColor: palette.creatorSurface, borderColor: palette.creatorBorder },
        ]}
      >
        <NativeAvatar
          user={{
            name: name.trim() || t('studio.media_create_preview_name', 'Nouveau média'),
            username: slug.trim() || 'mon-media',
            logoUrl,
            type: 'MEDIA',
          }}
          type="MEDIA"
          size="xl"
        />
        <View style={styles.previewInfo}>
          <NativeText variant="subheading" numberOfLines={1}>
            {name.trim() || t('studio.media_create_preview_name', 'Nouveau média')}
          </NativeText>
          <NativeText variant="caption" tone="secondary" numberOfLines={1}>
            {slug.trim() ? `${slug.trim()}.qoe.fi` : 'mon-media.qoe.fi'}
          </NativeText>
          <NativeButton
            label={
              logoUrl
                ? t('studio.media_create_logo_change', 'Changer le logo')
                : t('studio.media_create_logo_pick', 'Choisir un logo')
            }
            variant="secondary"
            size="sm"
            icon={<ImagePlus size={14} color={palette.primary} strokeWidth={2} />}
            onPress={() => void pickLogo()}
            loading={uploadingLogo}
            disabled={busy}
          />
        </View>
      </View>

      <View
        style={[styles.formCard, { backgroundColor: palette.card, borderColor: palette.border }]}
      >
        {error ? <NativeInlineMessage message={error} tone="danger" /> : null}
        <NativeTextField
          label={t('studio.media_create_name', 'Nom')}
          value={name}
          onChangeText={(value) => {
            setName(value);
            setError(null);
            if (!slugTouched) setSlug(slugify(value));
          }}
          placeholder={t('studio.media_create_name_placeholder', 'Nom de la publication')}
          maxLength={120}
          editable={!busy}
        />
        <NativeTextField
          label={t('studio.media_create_slug', 'Identifiant (slug)')}
          value={slug}
          onChangeText={(value) => {
            setSlugTouched(true);
            setSlug(slugify(value));
            setError(null);
          }}
          placeholder="mon-media"
          autoCapitalize="none"
          autoCorrect={false}
          editable={!busy}
          description={t(
            'studio.media_create_slug_hint',
            'Lettres minuscules, chiffres et tirets. Sert d’adresse publique.'
          )}
        />
        <NativeTextField
          label={t('studio.media_create_bio', 'Présentation (optionnel)')}
          value={bio}
          onChangeText={(value) => {
            setBio(value);
            setError(null);
          }}
          placeholder={t('studio.media_create_bio_placeholder', 'Présentez votre média')}
          multiline
          maxLength={500}
          editable={!busy}
          inputStyle={styles.bioInput}
        />
      </View>

      <NativeButton
        label={t('studio.media_create_submit', 'Créer le média')}
        onPress={() => void submit()}
        loading={creating}
        disabled={busy}
        fullWidth
      />
      <NativeInlineMessage
        message={t(
          'studio.media_create_footnote',
          'Le média créé devient l’espace de travail actif. Vous pourrez régler sa navigation, ses réseaux et son domaine dans les réglages.'
        )}
      />
    </>
  );
}

export function StudioMediaCreateScreen() {
  const { publisherId, isCreator, isLoading, refetch } = useStudioWorkspace();
  const allowed = Boolean(publisherId) && isCreator;

  return (
    <StudioScreenShell
      title={t('studio.media_create_title', 'Créer un média')}
      subtitle={t('studio.media_create_subtitle', 'Nouvelle publication')}
    >
      {isLoading ? (
        <NativeLoadingState label={t('studio.loading', 'Chargement du studio…')} />
      ) : !publisherId ? (
        <NativeEmptyState
          title={t('studio.no_workspace_title', 'Aucune publication')}
          message={t(
            'studio.no_workspace_message',
            'Ce compte n’est rattaché à aucune publication. Impossible d’ouvrir le studio.'
          )}
          action={{
            label: t('studio.retry', 'Réessayer'),
            onPress: refetch,
            variant: 'secondary',
          }}
        />
      ) : !isCreator ? (
        <NativeEmptyState
          title={t('studio.restricted_title', 'Espace auteur')}
          message={t(
            'studio.restricted_message',
            'Le studio est réservé aux comptes créateurs et administrateurs.'
          )}
        />
      ) : null}
      {allowed ? <CreateMediaForm /> : null}
    </StudioScreenShell>
  );
}

const styles = StyleSheet.create({
  previewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
  },
  previewInfo: {
    flex: 1,
    minWidth: 0,
    gap: 6,
    alignItems: 'flex-start',
  },
  formCard: {
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: Spacing.sm,
  },
  bioInput: {
    minHeight: 100,
    textAlignVertical: 'top',
  },
});
