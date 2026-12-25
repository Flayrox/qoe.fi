// =====================================================================
// 📚 EbooksScreen — Mes livres & Notes transversales (/ebooks)
// =====================================================================
// Migré v2 : 100 % Lucide, useNativeTheme(), NativeText, CustomSubHeader,
// NativeStickyTabs (Livres · Notes), NativeSearchPill et NativeSheet.
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { router } from 'expo-router';
import { BookOpen, ChevronRight, StickyNote, Trash2, Upload } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  NativeBadge,
  NativeButton,
  NativeCard,
  NativeEmptyState,
  NativeErrorState,
  NativeLoadingState,
  NativeScreen,
  NativeSearchPill,
  NativeSheet,
  NativeStickyTabs,
  NativeText,
  Toast,
  useNativeTheme,
  type NativeStickyTabItem,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { formatDate } from '@qoe/formatters';
import { getI18n } from '@qoe/i18n/core';
import type { StudioEbookNoteRef, StudioEbookSummary } from '@qoe/sdk/mobile';

const MAX_EBOOK_BYTES = 20 * 1024 * 1024;
type EbooksTab = 'books' | 'notes';

function getActiveLocale(): string {
  const locale = getI18n().locale?.trim();
  return locale || 'fr';
}

function formatNoteDate(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return formatDate(date, { day: 'numeric', month: 'short', year: 'numeric' }, getActiveLocale());
}

export function EbooksScreen() {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<EbooksTab>('books');
  const [noteQueryText, setNoteQueryText] = useState('');
  const [confirmBookId, setConfirmBookId] = useState<string | null>(null);
  const [deletingBookId, setDeletingBookId] = useState<string | null>(null);
  const [confirmNote, setConfirmNote] = useState<StudioEbookNoteRef | null>(null);
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const booksQuery = useQuery({
    queryKey: ['ebooks'],
    queryFn: async () => {
      const res = await apiClient.listEbooks({ limit: 100 });
      if (!res.ok) throw new Error(res.error);
      return res.data.items ?? [];
    },
  });

  const trimmedQuery = noteQueryText.trim();
  const notesQuery = useQuery({
    queryKey: ['ebook-notes', 'all', trimmedQuery],
    queryFn: async () => {
      const res = await apiClient.listAllEbookNotes(trimmedQuery ? { q: trimmedQuery } : undefined);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  const books = booksQuery.data ?? [];
  const notes = notesQuery.data?.items ?? [];
  const notesTotal = notesQuery.data?.total ?? notes.length;

  const tabs: readonly NativeStickyTabItem<EbooksTab>[] = useMemo(
    () => [
      {
        key: 'books',
        label: t('ebooks.tab_books', 'Livres'),
        badge: books.length > 0 ? books.length : undefined,
      },
      {
        key: 'notes',
        label: t('ebooks.tab_notes', 'Notes'),
        badge: notesTotal > 0 ? notesTotal : undefined,
      },
    ],
    [books.length, notesTotal]
  );

  const removeBook = async (id: string) => {
    setConfirmBookId(null);
    setDeletingBookId(id);
    try {
      const res = await apiClient.deleteEbook(id);
      if (!res.ok) throw new Error(res.error);
      playHaptic('Success');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['ebooks'] }),
        queryClient.invalidateQueries({ queryKey: ['ebook-notes'] }),
      ]);
      Toast.show(t('ebooks.deleted', 'Livre supprimé.'), 'success');
    } catch (err) {
      playHaptic('Error');
      Toast.show(
        err instanceof Error ? err.message : t('ebooks.delete_error', 'Suppression impossible'),
        'error'
      );
    } finally {
      setDeletingBookId(null);
    }
  };

  const removeNote = async (target: StudioEbookNoteRef) => {
    setConfirmNote(null);
    setDeletingNoteId(target.id);
    try {
      const res = await apiClient.deleteEbookNote(target.ebookId, target.id);
      if (!res.ok) throw new Error(res.error);
      playHaptic('Success');
      await queryClient.invalidateQueries({ queryKey: ['ebook-notes'] });
      Toast.show(t('ebooks.note_deleted', 'Note supprimée.'), 'success');
    } catch (err) {
      playHaptic('Error');
      Toast.show(
        err instanceof Error
          ? err.message
          : t('ebooks.note_delete_error', 'Suppression impossible'),
        'error'
      );
    } finally {
      setDeletingNoteId(null);
    }
  };

  const importEpub = async () => {
    if (importing) return;
    playHaptic('Light');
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
        playHaptic('Warning');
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
      playHaptic('Success');
      await queryClient.invalidateQueries({ queryKey: ['ebooks'] });
      Toast.show(t('ebooks.imported', 'Livre importé.'), 'success');
    } catch (err) {
      playHaptic('Error');
      Toast.show(
        err instanceof Error ? err.message : t('ebooks.import_error', 'Import impossible'),
        'error'
      );
    } finally {
      setImporting(false);
    }
  };

  const topOffset = insets.top + 60;

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <CustomSubHeader
        title={t('ebooks.title', 'Mes livres')}
        subtitle={t('ebooks.subtitle', 'Bibliothèque EPUB & notes')}
      />

      <View
        style={[styles.tabsWrap, { paddingTop: topOffset, backgroundColor: palette.background }]}
      >
        <NativeStickyTabs
          items={tabs}
          value={tab}
          onChange={(next) => {
            playHaptic('Selection');
            setTab(next);
          }}
        />
      </View>

      {tab === 'books' ? (
        <NativeScreen
          scroll
          edges={['bottom']}
          contentContainerStyle={styles.content}
          padded
          scrollProps={{ keyboardShouldPersistTaps: 'handled' }}
        >
          <NativeButton
            label={t('ebooks.import', 'Importer un EPUB')}
            onPress={() => void importEpub()}
            loading={importing}
            variant="secondary"
            size="md"
            fullWidth
            icon={<Upload size={17} color={palette.text} strokeWidth={2} />}
            accessibilityLabel={t('ebooks.import', 'Importer un EPUB')}
          />

          {booksQuery.isPending ? (
            <NativeLoadingState label={t('common.loading', 'Chargement...')} />
          ) : booksQuery.isError ? (
            <NativeErrorState
              message={t('ebooks.error', 'Impossible de charger vos livres')}
              onRetry={() => void booksQuery.refetch()}
              retryLabel={t('common.retry', 'Réessayer')}
            />
          ) : books.length === 0 ? (
            <NativeEmptyState
              icon={<BookOpen size={28} color={palette.primary} strokeWidth={1.85} />}
              title={t('ebooks.empty_title', 'Aucun livre')}
              message={t(
                'ebooks.empty',
                'Aucun livre pour le moment. Importez un EPUB (20 Mo max).'
              )}
            />
          ) : (
            <>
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
                  deleting={deletingBookId === book.id}
                  onOpen={() => {
                    playHaptic('Light');
                    router.push({ pathname: '/ebooks/[id]', params: { id: book.id } });
                  }}
                  onDelete={() => {
                    playHaptic('Light');
                    setConfirmBookId(book.id);
                  }}
                />
              ))}
            </>
          )}
        </NativeScreen>
      ) : (
        <NativeScreen
          scroll
          edges={['bottom']}
          contentContainerStyle={styles.content}
          padded
          scrollProps={{ keyboardShouldPersistTaps: 'handled' }}
        >
          <NativeSearchPill
            value={noteQueryText}
            onChangeText={setNoteQueryText}
            placeholder={t('ebooks.notes_search', 'Rechercher dans mes notes…')}
            clearAccessibilityLabel={t('common.clear', 'Effacer')}
          />

          {notesQuery.isPending ? (
            <NativeLoadingState label={t('common.loading', 'Chargement...')} />
          ) : notesQuery.isError ? (
            <NativeErrorState
              message={t('ebooks.notes_error', 'Impossible de charger vos notes.')}
              onRetry={() => void notesQuery.refetch()}
              retryLabel={t('common.retry', 'Réessayer')}
            />
          ) : notes.length === 0 ? (
            <NativeEmptyState
              icon={<StickyNote size={28} color={palette.primary} strokeWidth={1.85} />}
              title={
                trimmedQuery
                  ? t('ebooks.notes_search_empty_title', 'Aucun résultat')
                  : t('ebooks.notes_empty_title', 'Aucune note')
              }
              message={
                trimmedQuery
                  ? t('ebooks.notes_search_empty', 'Aucune note ne correspond à votre recherche.')
                  : t(
                      'ebooks.notes_empty',
                      'Ajoutez des notes en lisant un livre : elles apparaîtront toutes ici.'
                    )
              }
            />
          ) : (
            <>
              {notesQuery.data?.truncated ? (
                <NativeText variant="micro" tone="tertiary">
                  {t(
                    'ebooks.notes_truncated',
                    'Affichage limité aux notes les plus récentes. Affinez votre recherche.'
                  )}
                </NativeText>
              ) : null}
              {notes.map((note) => (
                <EbookNoteRow
                  key={note.id}
                  note={note}
                  deleting={deletingNoteId === note.id}
                  onOpenBook={() => {
                    playHaptic('Light');
                    router.push({ pathname: '/ebooks/[id]', params: { id: note.ebookId } });
                  }}
                  onDelete={() => {
                    playHaptic('Light');
                    setConfirmNote(note);
                  }}
                />
              ))}
            </>
          )}
        </NativeScreen>
      )}

      <NativeSheet
        visible={confirmBookId !== null}
        onClose={() => setConfirmBookId(null)}
        title={t('ebooks.delete_confirm_title', 'Supprimer ce livre ?')}
        showCancel
        cancelLabel={t('common.cancel', 'Annuler')}
        bottomInset={insets.bottom}
        groups={[
          {
            items: [
              {
                key: 'delete-ebook',
                label: t('ebooks.delete_confirm', 'Supprimer définitivement'),
                icon: Trash2,
                destructive: true,
                onPress: () => {
                  if (confirmBookId) void removeBook(confirmBookId);
                },
              },
            ],
          },
        ]}
      />

      <NativeSheet
        visible={confirmNote !== null}
        onClose={() => setConfirmNote(null)}
        title={t('ebooks.note_delete_confirm_title', 'Supprimer cette note ?')}
        subtitle={confirmNote?.ebookTitle}
        showCancel
        cancelLabel={t('common.cancel', 'Annuler')}
        bottomInset={insets.bottom}
        groups={[
          {
            items: [
              {
                key: 'delete-note',
                label: t('ebooks.note_delete_confirm', 'Supprimer la note'),
                icon: Trash2,
                destructive: true,
                onPress: () => {
                  if (confirmNote) void removeNote(confirmNote);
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
  const pct = Math.min(Math.max(book.progressPct ?? 0, 0), 100);
  const progress =
    pct > 0
      ? `${t('ebooks.chapter_progress', 'Chapitre {current}/{total}', {
          current: Math.min(Math.max(book.progressChapter + 1, 1), Math.max(book.chapterCount, 1)),
          total: Math.max(book.chapterCount, 1),
        })} · ${pct} %`
      : null;

  return (
    <NativeCard variant="outlined" padding="md" style={styles.card}>
      <NativeCard
        variant="plain"
        padding="none"
        onPress={onOpen}
        accessibilityLabel={`${book.title}${book.author ? ` — ${book.author}` : ''}`}
      >
        <View style={styles.bookHeader}>
          <View style={[styles.bookIcon, { backgroundColor: palette.primarySoft }]}>
            <BookOpen size={18} color={palette.primary} strokeWidth={2} />
          </View>
          <View style={styles.bookBody}>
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
          </View>
          <ChevronRight size={18} color={palette.textTertiary} strokeWidth={2} />
        </View>

        {progress ? (
          <View style={styles.progressWrap}>
            <View style={[styles.progressTrack, { backgroundColor: palette.surfaceElevated }]}>
              <View
                style={[
                  styles.progressFill,
                  { backgroundColor: palette.primary, width: `${pct}%` },
                ]}
              />
            </View>
            <NativeText variant="footnote" tone="brand" tabularNums>
              {progress}
            </NativeText>
          </View>
        ) : null}
      </NativeCard>

      <View style={styles.actions}>
        <NativeButton
          label={t('ebooks.read', 'Lire')}
          onPress={onOpen}
          variant="secondary"
          size="sm"
          icon={<BookOpen size={15} color={palette.text} strokeWidth={2} />}
          accessibilityLabel={t('ebooks.read_title', 'Lire {title}', { title: book.title })}
        />
        <NativeButton
          label={t('ebooks.delete', 'Supprimer')}
          onPress={onDelete}
          variant="ghost"
          size="sm"
          loading={deleting}
          icon={<Trash2 size={15} color={palette.destructive} strokeWidth={1.85} />}
          accessibilityLabel={t('ebooks.delete_title', 'Supprimer {title}', {
            title: book.title,
          })}
          textStyle={{ color: palette.destructive }}
        />
      </View>
    </NativeCard>
  );
}

function EbookNoteRow({
  note,
  deleting,
  onOpenBook,
  onDelete,
}: {
  note: StudioEbookNoteRef;
  deleting: boolean;
  onOpenBook: () => void;
  onDelete: () => void;
}) {
  const { palette } = useNativeTheme();
  const chapterLabel =
    note.chapterTitle ||
    t('ebooks.chapter', 'Chapitre {n}', { n: Math.max(0, note.chapterIndex) + 1 });

  return (
    <NativeCard variant="outlined" padding="md" style={styles.card}>
      <NativeCard variant="plain" padding="none" onPress={onOpenBook} style={styles.noteContent}>
        <View style={styles.noteHeader}>
          <NativeBadge label={chapterLabel} tone="outline" size="sm" />
          <NativeText variant="micro" tone="tertiary" style={styles.dateRight}>
            {formatNoteDate(note.updatedAt || note.createdAt)}
          </NativeText>
        </View>

        <View style={styles.noteBookRow}>
          <NativeText variant="footnoteStrong" numberOfLines={1} style={styles.flexShrink}>
            {note.ebookTitle}
          </NativeText>
          {note.ebookAuthor ? (
            <NativeText variant="micro" tone="secondary" numberOfLines={1}>
              {note.ebookAuthor}
            </NativeText>
          ) : null}
        </View>

        {note.excerpt ? (
          <View style={[styles.excerptBox, { borderLeftColor: palette.primary }]}>
            <NativeText variant="editorialBody" italic tone="secondary" numberOfLines={4}>
              « {note.excerpt} »
            </NativeText>
          </View>
        ) : null}

        <NativeText variant="body">{note.note}</NativeText>
      </NativeCard>

      <View style={styles.actions}>
        <NativeButton
          label={t('ebooks.open_book', 'Ouvrir le livre')}
          onPress={onOpenBook}
          variant="secondary"
          size="sm"
          icon={<BookOpen size={15} color={palette.text} strokeWidth={2} />}
        />
        <NativeButton
          label={t('ebooks.delete', 'Supprimer')}
          onPress={onDelete}
          variant="ghost"
          size="sm"
          loading={deleting}
          icon={<Trash2 size={15} color={palette.destructive} strokeWidth={1.85} />}
          textStyle={{ color: palette.destructive }}
        />
      </View>
    </NativeCard>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  tabsWrap: {
    zIndex: 10,
  },
  content: {
    paddingTop: Spacing.three,
    paddingBottom: Spacing.xl,
    gap: Spacing.two + 2,
  },
  card: {
    gap: Spacing.two,
  },
  bookHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  bookIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  bookBody: {
    flex: 1,
    minWidth: 0,
  },
  meta: {
    marginTop: 2,
  },
  progressWrap: {
    marginTop: Spacing.two,
    gap: 6,
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressFill: {
    height: 4,
    borderRadius: 2,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  noteContent: {
    gap: Spacing.two,
  },
  noteHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dateRight: {
    marginLeft: 'auto',
  },
  noteBookRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  flexShrink: {
    flexShrink: 1,
    minWidth: 0,
  },
  excerptBox: {
    borderLeftWidth: 2,
    paddingLeft: Spacing.two,
  },
});
