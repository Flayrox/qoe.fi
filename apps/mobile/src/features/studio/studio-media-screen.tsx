// =====================================================================
// 🖼️ StudioMediaScreen — médiathèque (mobile)
// =====================================================================
// GET /v1/media-assets?q=&limit=&offset= (paginé, session JWT).
// Envoi d'image passe par la route modérée /api/upload (dossier articles).
// L'API n'expose ni suppression ni enregistrement direct pratique
// (POST /v1/media-assets exige sha256/storagePath) : on ne les invente pas.
// =====================================================================

import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as WebBrowser from 'expo-web-browser';
import { useState, type ReactNode } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  NativeBadge,
  NativeButton,
  NativeCard,
  NativeEmptyState,
  NativeErrorState,
  NativeInlineMessage,
  NativeLoadingState,
  NativeScreen,
  NativeSearchField,
  NativeText,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';
import { uploadImage } from '@/lib/upload';
import { formatDate } from '@qoe/formatters';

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

function formatDay(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return formatDate(date, { day: 'numeric', month: 'short', year: 'numeric' });
}

function StudioShell({ children }: { children: ReactNode }) {
  const { palette } = useNativeTheme();
  return (
    <View style={{ flex: 1, backgroundColor: palette.background }}>
      <CustomSubHeader
        title={t('studio.media_title', 'Médias')}
        subtitle={t('studio.media_subtitle', 'Médiathèque')}
      />
      <NativeScreen
        scroll
        edges={['bottom']}
        padded
        contentContainerStyle={{ paddingTop: 115, paddingBottom: 64, gap: Spacing.md }}
        scrollProps={{ keyboardShouldPersistTaps: 'handled' }}
      >
        {children}
      </NativeScreen>
    </View>
  );
}

function MediaContent({ publisherId }: { publisherId: string }) {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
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

  const pickAndUpload = async () => {
    if (uploading) return;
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
      Toast.show(t('studio.media_uploaded', 'Image envoyée dans la médiathèque.'), 'success');
      await queryClient.invalidateQueries({
        queryKey: ['studio', 'media', publisherId],
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : t('studio.media_upload_error', 'Envoi impossible.');
      setUploadError(message);
      Toast.show(message, 'error');
    } finally {
      setUploading(false);
    }
  };

  const removeAsset = async (assetId: string) => {
    if (deletingId) return;
    setDeletingId(assetId);
    try {
      const res = await apiClient.deleteMediaAsset(assetId);
      if (!res.ok) throw new Error(res.error);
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
      <NativeSearchField
        value={search}
        onChangeText={setSearch}
        placeholder={t('studio.media_search_placeholder', 'Rechercher un média')}
        onSubmitEditing={() => setAppliedQuery(search.trim())}
        accessibilityLabel={t('studio.media_search_label', 'Rechercher un média')}
        clearAccessibilityLabel={t('studio.clear', 'Effacer')}
      />
      <View style={styles.actionsRow}>
        <NativeButton
          label={t('studio.media_search_button', 'Rechercher')}
          variant="outline"
          size="sm"
          onPress={() => setAppliedQuery(search.trim())}
        />
        <NativeButton
          label={t('studio.media_upload', 'Envoyer une image')}
          size="sm"
          onPress={() => void pickAndUpload()}
          loading={uploading}
        />
      </View>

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
        />
      ) : (
        <>
          <View style={styles.grid}>
            {assets.map((asset) => {
              const name = fileNameFromUrl(asset.url);
              return (
                <View
                  key={asset.id}
                  style={[styles.tile, { backgroundColor: palette.backgroundElement }]}
                >
                  <Pressable
                    onPress={() => void WebBrowser.openBrowserAsync(asset.url)}
                    accessibilityRole="button"
                    accessibilityLabel={t('studio.media_open_label', 'Ouvrir {name}', { name })}
                  >
                    <Image
                      source={{ uri: asset.url }}
                      style={styles.tileImage}
                      contentFit="cover"
                      transition={150}
                      accessibilityLabel={name}
                    />
                    <View style={styles.tileMeta}>
                      <NativeText variant="caption" numberOfLines={1} tone="secondary">
                        {name}
                      </NativeText>
                      <View style={styles.tileBadges}>
                        <NativeBadge label={asset.targetType} tone="outline" />
                        <NativeText variant="caption" tone="tertiary">
                          {formatDay(asset.createdAt)}
                        </NativeText>
                      </View>
                    </View>
                  </Pressable>
                  <View style={styles.tileActions}>
                    <NativeButton
                      label={t('studio.delete', 'Supprimer')}
                      variant="ghost"
                      size="sm"
                      onPress={() => confirmDelete(asset.id, name)}
                      loading={deletingId === asset.id}
                      disabled={Boolean(deletingId)}
                    />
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

      <NativeCard padding="md">
        <NativeInlineMessage
          message={t(
            'studio.media_footnote',
            'La suppression retire l’image de la médiathèque et du stockage quand aucun autre contenu ne l’utilise.'
          )}
        />
      </NativeCard>
    </>
  );
}

export function StudioMediaScreen() {
  const { palette } = useNativeTheme();
  const { publisherId, isCreator, isLoading, refetch } = useStudioWorkspace();
  const allowed = Boolean(publisherId) && isCreator;

  return (
    <StudioShell>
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
          icon={<NativeText color={palette.textSecondary}>◌</NativeText>}
          title={t('studio.restricted_title', 'Espace auteur')}
          message={t(
            'studio.restricted_message',
            'Le studio est réservé aux comptes créateurs et administrateurs.'
          )}
        />
      ) : null}
      {allowed && publisherId ? <MediaContent publisherId={publisherId} /> : null}
    </StudioShell>
  );
}

const styles = StyleSheet.create({
  actionsRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    flexWrap: 'wrap',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  tile: {
    flexBasis: '47%',
    flexGrow: 1,
    borderRadius: 12,
    overflow: 'hidden',
  },
  tileImage: {
    width: '100%',
    height: 130,
  },
  tileMeta: {
    gap: Spacing.xs,
    padding: Spacing.sm,
  },
  tileBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.xs,
  },
  tileActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: Spacing.xs,
    paddingBottom: Spacing.xs,
  },
});
