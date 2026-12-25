// =====================================================================
// 📚 EbooksScreen — Mes livres (EPUB personnels, GET /v1/me/ebooks)
// =====================================================================
// Bibliothèque privée : liste, progression, import EPUB (sélecteur de
// documents + upload multipart vers /v1/me/ebooks), lecture dans /ebooks/[id]
// et suppression (confirmation).
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  ActionSheet,
  NativeButton,
  NativeCard,
  NativeEmptyState,
  NativeErrorState,
  NativeLoadingState,
  NativeScreen,
  NativeText,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';
import type { StudioEbookSummary } from '@qoe/sdk/mobile';

const MAX_EBOOK_BYTES = 20 * 1024 * 1024;

export function EbooksScreen() {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const query = useQuery({
    queryKey: ['ebooks'],
    queryFn: async () => {
      const res = await apiClient.listEbooks({ limit: 100 });
      if (!res.ok) throw new Error(res.error);
      return res.data.items ?? [];
    },
  });

  const remove = async (id: string) => {
    setConfirmId(null);
    setDeletingId(id);
    try {
      const res = await apiClient.deleteEbook(id);
      if (!res.ok) throw new Error(res.error);
      await queryClient.invalidateQueries({ queryKey: ['ebooks'] });
      Toast.show(t('ebooks.deleted', 'Livre supprimé.'), 'success');
    } catch (err) {
      Toast.show(
        err instanceof Error ? err.message : t('ebooks.delete_error', 'Suppression impossible'),
        'error'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const importEpub = async () => {
    if (importing) return;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/epub+zip'],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled) return;
      const asset = result.assets?.[0];
      if (!asset) return;
      if (asset.size && asset.size > MAX_EBOOK_BYTES) {
        Toast.show(t('ebooks.import_too_large', 'Fichier trop volumineux (20 Mo max).'), 'error');
        return;
      }
      setImporting(true);
      const res = await apiClient.uploadEbook({
        uri: asset.uri,
        name: asset.name || 'book.epub',
        mimeType: asset.mimeType || 'application/epub+zip',
        blob: asset.file,
      });
      if (!res.ok) throw new Error(res.error);
      await queryClient.invalidateQueries({ queryKey: ['ebooks'] });
      Toast.show(t('ebooks.imported', 'Livre importé.'), 'success');
    } catch (err) {
      Toast.show(
        err instanceof Error ? err.message : t('ebooks.import_error', 'Import impossible'),
        'error'
      );
    } finally {
      setImporting(false);
    }
  };

  const books = query.data ?? [];

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <CustomSubHeader title={t('ebooks.title', 'Mes livres')} />
      <View style={styles.importBar}>
        <NativeButton
          label={t('ebooks.import', 'Importer un EPUB')}
          onPress={() => void importEpub()}
          loading={importing}
          variant="secondary"
          size="md"
          fullWidth
          accessibilityLabel={t('ebooks.import', 'Importer un EPUB')}
        />
      </View>
      {query.isPending ? (
        <NativeLoadingState label={t('common.loading', 'Chargement...')} />
      ) : query.isError ? (
        <NativeErrorState
          message={t('ebooks.error', 'Impossible de charger vos livres')}
          onRetry={() => void query.refetch()}
          retryLabel={t('common.retry', 'Réessayer')}
        />
      ) : books.length === 0 ? (
        <NativeEmptyState
          message={t('ebooks.empty', 'Aucun livre pour le moment. Importez un EPUB (20 Mo max).')}
        />
      ) : (
        <NativeScreen
          scroll
          edges={['bottom']}
          contentContainerStyle={styles.content}
          padded
          scrollProps={{ keyboardShouldPersistTaps: 'handled' }}
        >
          <NativeText variant="footnote" tone="secondary">
            {t(
              'ebooks.footnote',
              'Vos EPUBs sont strictement personnels — jamais publiés, jamais partagés.'
            )}
          </NativeText>
          {books.map((book) => (
            <EbookRow
              key={book.id}
              book={book}
              deleting={deletingId === book.id}
              onOpen={() => router.push({ pathname: '/ebooks/[id]', params: { id: book.id } })}
              onDelete={() => setConfirmId(book.id)}
            />
          ))}
        </NativeScreen>
      )}
      <ActionSheet
        visible={confirmId !== null}
        title={t('ebooks.delete_confirm_title', 'Supprimer ce livre ?')}
        onClose={() => setConfirmId(null)}
        groups={[
          {
            items: [
              {
                key: 'delete-ebook',
                label: t('ebooks.delete_confirm', 'Supprimer définitivement'),
                icon: { ios: 'trash', android: 'delete', web: 'delete' } as const,
                destructive: true,
                onPress: () => {
                  if (confirmId) void remove(confirmId);
                },
              },
            ],
          },
        ]}
      />
    </View>
  );
}

function EbookRow({
  book,
  deleting,
  onOpen,
  onDelete,
}: {
  book: StudioEbookSummary;
  deleting: boolean;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const { palette } = useNativeTheme();
  const progress =
    book.progressPct > 0
      ? `${t('ebooks.chapter_progress', 'Chapitre {current}/{total}', {
          current: Math.min(Math.max(book.progressChapter + 1, 1), Math.max(book.chapterCount, 1)),
          total: Math.max(book.chapterCount, 1),
        })} · ${book.progressPct} %`
      : null;

  return (
    <NativeCard variant="outlined" padding="md" style={styles.card}>
      <NativeCard
        variant="plain"
        padding="none"
        onPress={onOpen}
        accessibilityLabel={`${book.title}${book.author ? ` — ${book.author}` : ''}`}
      >
        <NativeText variant="bodyStrong" numberOfLines={2}>
          {book.title}
        </NativeText>
        <NativeText variant="caption" tone="secondary" style={styles.meta}>
          {book.author || t('ebooks.unknown_author', 'Auteur inconnu')}
          {book.chapterCount > 0
            ? ` · ${t('ebooks.chapters_count', '{count} chapitres', {
                count: book.chapterCount,
              })}`
            : ''}
          {book.language ? ` · ${book.language.toUpperCase()}` : ''}
        </NativeText>
        {progress ? (
          <NativeText variant="footnote" tone="brand" style={styles.progress}>
            {progress}
          </NativeText>
        ) : null}
      </NativeCard>
      <View style={styles.actions}>
        <NativeButton
          label={t('ebooks.read', 'Lire')}
          onPress={onOpen}
          variant="secondary"
          size="sm"
          accessibilityLabel={t('ebooks.read_title', 'Lire {title}', { title: book.title })}
        />
        <NativeButton
          label={t('ebooks.delete', 'Supprimer')}
          onPress={onDelete}
          variant="ghost"
          size="sm"
          loading={deleting}
          accessibilityLabel={t('ebooks.delete_title', 'Supprimer {title}', {
            title: book.title,
          })}
          textStyle={{ color: palette.destructive }}
        />
      </View>
    </NativeCard>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  importBar: {
    paddingHorizontal: Spacing.three,
    paddingTop: 105,
    paddingBottom: Spacing.two,
  },
  content: {
    paddingTop: Spacing.two,
    paddingBottom: Spacing.lg,
    gap: Spacing.two,
  },
  card: {
    gap: Spacing.two,
  },
  meta: {
    marginTop: 2,
  },
  progress: {
    marginTop: Spacing.one,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
});
