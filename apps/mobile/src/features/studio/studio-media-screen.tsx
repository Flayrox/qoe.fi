// =====================================================================
// 🖼️ StudioMediaScreen — Médiathèque `/studio/assets` (v2)
// =====================================================================
// GET /v1/media-assets?q=&limit=&offset= (paginé, session JWT).
// Envoi via /api/upload (dossier articles). Recherche instantanée
// `NativeSearchPill`, grille propre `creatorSurface`/`creatorBorder`,
// actions `⋯` via `NativeDropdownMenu` (Ouvrir, Supprimer).
// =====================================================================

import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as WebBrowser from 'expo-web-browser';
import { Ellipsis, ExternalLink, ImagePlus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { formatStudioDay } from './studio-format';
import { StudioScreenShell } from './studio-shell';
import { LiquidElasticButton } from '@/components/liquid-tab-bar/LiquidElasticButton';
import {
  NATIVE_RADII,
  NativeBadge,
  NativeButton,
  NativeDropdownMenu,
  NativeEmptyState,
  NativeErrorState,
  NativeInlineMessage,
  NativeLoadingState,
  NativeSearchPill,
  NativeText,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { uploadImage } from '@/lib/upload';

const PAGE_SIZE = 24;

function fileNameFromUrl(url: string): string {
  try {
    const clean = url.split('?')[0]?.split('#')[0] ?? url;
    const segment = clean.split('/').filter(Boolean).pop() ?? clean;
    return decodeURIComponent(segment);
  } catch {
    return url;
  }
}

function MediaContent({
  publisherId,
  uploading,
  uploadError,
  onPickUpload,
}: {
  publisherId: string;
  uploading: boolean;
  uploadError: string | null;
  onPickUpload: () => Promise<void>;
}) {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const mediaQuery = useInfiniteQuery({
    queryKey: ['studio', 'media', publisherId, appliedQuery],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const res = await apiClient.listMediaAssets({
        q: appliedQuery || undefined,
        offset: pageParam,
        limit: PAGE_SIZE,
      });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.nextOffset : undefined),
  });

  const assets = mediaQuery.data?.pages.flatMap((page) => page.items ?? []) ?? [];

  const removeAsset = async (assetId: string) => {
    if (deletingId) return;
    setDeletingId(assetId);
    try {
      const res = await apiClient.deleteMediaAsset(assetId);
      if (!res.ok) throw new Error(res.error);
      playHaptic('Success');
      await queryClient.invalidateQueries({ queryKey: ['studio', 'media', publisherId] });
      Toast.show(t('studio.media_deleted', 'Média supprimé.'), 'success');
    } catch (err) {
      Toast.show(
        err instanceof Error
          ? err.message
          : t('studio.media_delete_error', 'Suppression impossible.'),
        'error'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const confirmDelete = (assetId: string, name: string) => {
    if (deletingId) return;
    Alert.alert(
      t('studio.media_delete_title', 'Supprimer ce média ?'),
      t('studio.media_delete_message', '« {name} » sera supprimé de la médiathèque.', {
        name,
      }),
      [
        { text: t('studio.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('studio.delete', 'Supprimer'),
          style: 'destructive',
          onPress: () => void removeAsset(assetId),
        },
      ]
    );
  };

  return (
    <>
      <NativeSearchPill
        value={search}
        onChangeText={(value) => {
          setSearch(value);
          if (!value.trim() && appliedQuery) setAppliedQuery('');
        }}
        placeholder={t('studio.media_search_placeholder', 'Rechercher un média')}
        onSubmitEditing={() => setAppliedQuery(search.trim())}
        accessibilityLabel={t('studio.media_search_label', 'Rechercher un média')}
        clearAccessibilityLabel={t('studio.clear', 'Effacer')}
        cancelLabel={t('common.cancel', 'Annuler')}
      />

      {uploadError ? <NativeInlineMessage message={uploadError} tone="danger" /> : null}

      {mediaQuery.isPending ? (
        <NativeLoadingState label={t('studio.media_loading', 'Chargement de la médiathèque…')} />
      ) : mediaQuery.isError ? (
        <NativeErrorState
          message={
            mediaQuery.error instanceof Error
              ? mediaQuery.error.message
              : t('studio.media_error', 'Impossible de charger la médiathèque.')
          }
          onRetry={() => void mediaQuery.refetch()}
          retryLabel={t('studio.retry', 'Réessayer')}
        />
      ) : assets.length === 0 ? (
        <NativeEmptyState
          title={t('studio.media_empty_title', 'Aucun média')}
          message={
            appliedQuery
              ? t('studio.media_empty_search', 'Aucun média ne correspond à cette recherche.')
              : t(
                  'studio.media_empty_message',
                  'Envoyez une image : elle passera par la même route modérée que le web.'
                )
          }
          action={
            appliedQuery
              ? undefined
              : {
                  label: t('studio.media_upload', 'Envoyer une image'),
                  onPress: () => void onPickUpload(),
                  loading: uploading,
                }
          }
        />
      ) : (
        <>
          <View style={styles.grid}>
            {assets.map((asset) => {
              const name = fileNameFromUrl(asset.url);
              return (
                <View
                  key={asset.id}
                  style={[
                    styles.tile,
                    {
                      backgroundColor: palette.creatorSurface,
                      borderColor: palette.creatorBorder,
                    },
                  ]}
                >
                  <Pressable
                    onPress={() => void WebBrowser.openBrowserAsync(asset.url)}
                    accessibilityRole="button"
                    accessibilityLabel={t('studio.media_open_label', 'Ouvrir {name}', { name })}
                  >
                    <Image
                      source={{ uri: asset.url }}
                      recyclingKey={asset.id}
                      style={[styles.tileImage, { backgroundColor: palette.surfaceElevated }]}
                      contentFit="cover"
                      transition={150}
                      accessibilityLabel={name}
                    />
                  </Pressable>
                  <View style={styles.tileMeta}>
                    <View style={styles.tileTitleRow}>
                      <NativeText
                        variant="caption"
                        numberOfLines={1}
                        tone="secondary"
                        style={styles.flex}
                      >
                        {name}
                      </NativeText>
                      <NativeDropdownMenu
                        title={name}
                        actions={[
                          {
                            id: 'open',
                            title: t('studio.open_article', 'Ouvrir'),
                            icon: ExternalLink,
                            sfSymbol: 'arrow.up.right.square',
                          },
                          {
                            id: 'delete',
                            title: t('studio.delete', 'Supprimer'),
                            icon: Trash2,
                            sfSymbol: 'trash',
                            destructive: true,
                            disabled: Boolean(deletingId),
                          },
                        ]}
                        onSelect={(actionId) => {
                          if (actionId === 'open') void WebBrowser.openBrowserAsync(asset.url);
                          else if (actionId === 'delete') confirmDelete(asset.id, name);
                        }}
                      >
                        <View
                          style={[styles.moreButton, { backgroundColor: palette.surfaceElevated }]}
                          accessibilityRole="button"
                          accessibilityLabel={t('studio.media_actions', 'Actions du média')}
                        >
                          <Ellipsis size={14} color={palette.textSecondary} strokeWidth={2} />
                        </View>
                      </NativeDropdownMenu>
                    </View>
                    <View style={styles.tileBadges}>
                      <NativeBadge label={asset.targetType} tone="outline" />
                      <NativeText variant="micro" tone="tertiary" tabularNums>
                        {formatStudioDay(asset.createdAt)}
                      </NativeText>
                    </View>
                  </View>
                </View>
              );
            })}
          </View>

          {mediaQuery.hasNextPage ? (
            <NativeButton
              label={t('studio.media_load_more', 'Charger plus')}
              variant="outline"
              onPress={() => void mediaQuery.fetchNextPage()}
              loading={mediaQuery.isFetchingNextPage}
              fullWidth
            />
          ) : null}
        </>
      )}

      <NativeInlineMessage
        message={t(
          'studio.media_footnote',
          'La suppression retire l’image de la médiathèque et du stockage quand aucun autre contenu ne l’utilise.'
        )}
      />
    </>
  );
}

export function StudioMediaScreen() {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const { publisherId, isCreator, isLoading, refetch } = useStudioWorkspace();
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const allowed = Boolean(publisherId) && isCreator;

  const pickAndUpload = async () => {
    if (uploading || !publisherId) return;
    setUploadError(null);
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
    });
    if (result.canceled || !result.assets?.[0]) return;
    setUploading(true);
    try {
      const asset = result.assets[0];
      await uploadImage(
        {
          uri: asset.uri,
          mimeType: asset.mimeType,
          fileSize: asset.fileSize,
          width: asset.width,
          height: asset.height,
        },
        'articles'
      );
      playHaptic('Success');
      Toast.show(t('studio.media_uploaded', 'Image envoyée dans la médiathèque.'), 'success');
      await queryClient.invalidateQueries({ queryKey: ['studio', 'media', publisherId] });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : t('studio.media_upload_error', 'Envoi impossible.');
      setUploadError(message);
      Toast.show(message, 'error');
    } finally {
      setUploading(false);
    }
  };

  return (
    <StudioScreenShell
      title={t('studio.assets_title', 'Médiathèque')}
      subtitle={t('studio.assets_subtitle', 'Images et fichiers')}
      headerRight={
        allowed ? (
          <LiquidElasticButton
            size={42}
            borderRadius={21}
            accessibilityLabel={t('studio.media_upload', 'Envoyer une image')}
            onPress={() => void pickAndUpload()}
            icon={<ImagePlus size={19} color={palette.primary} strokeWidth={2.2} />}
          />
        ) : undefined
      }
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
      {allowed && publisherId ? (
        <MediaContent
          publisherId={publisherId}
          uploading={uploading}
          uploadError={uploadError}
          onPickUpload={pickAndUpload}
        />
      ) : null}
    </StudioScreenShell>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    minWidth: 0,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  tile: {
    flexBasis: '47%',
    flexGrow: 1,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  tileImage: {
    width: '100%',
    height: 128,
  },
  tileMeta: {
    gap: 6,
    padding: 10,
  },
  tileTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  moreButton: {
    width: 26,
    height: 22,
    borderRadius: NATIVE_RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.xs,
  },
});
