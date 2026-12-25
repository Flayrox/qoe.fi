// =====================================================================
// 📖 EbookReaderScreen — Lecture d'un EPUB personnel (/ebooks/[id])
// =====================================================================
// Migré v2 : 100 % Lucide, useNativeTheme(), NativeText, CustomSubHeader,
// NativeSheet (chapitres + notes de lecture du livre).
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { File } from 'expo-file-system';
import { useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  List,
  Plus,
  StickyNote,
  Trash2,
} from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ArticleHtml } from '@/components/article/html-blocks';
import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  NativeBadge,
  NativeButton,
  NativeCard,
  NativeEmptyState,
  NativeErrorState,
  NativeIconButton,
  NativeLoadingState,
  NativeScreen,
  NativeSheet,
  NativeText,
  NativeTextField,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useUserSettings } from '@/hooks/use-user-settings';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { normalizeFontScale } from '@/lib/typography';

export function EbookReaderScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const id = typeof params.id === 'string' ? params.id : '';
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { data: userSettings } = useUserSettings();
  const fontScale = normalizeFontScale(userSettings?.fontScale);

  const [chapterIndex, setChapterIndex] = useState(0);
  const [hydrated, setHydrated] = useState(false);
  const [chaptersOpen, setChaptersOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [newNoteText, setNewNoteText] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const query = useQuery({
    queryKey: ['ebooks', 'detail', id],
    queryFn: async () => {
      const res = await apiClient.getEbook(id);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    enabled: Boolean(id),
  });

  const notesQuery = useQuery({
    queryKey: ['ebook-notes', 'book', id],
    queryFn: async () => {
      const res = await apiClient.listEbookNotes(id);
      if (!res.ok) throw new Error(res.error);
      return res.data.items ?? [];
    },
    enabled: Boolean(id),
  });

  const book = query.data ?? null;
  const chapters = book?.chapters ?? [];
  const bookNotes = notesQuery.data ?? [];

  useEffect(() => {
    if (!book || hydrated) return;
    const count = book.chapters?.length ?? 0;
    const start = Math.min(Math.max(0, book.progressChapter ?? 0), Math.max(0, count - 1));
    setChapterIndex(start);
    setHydrated(true);
  }, [book, hydrated]);

  const chapter = chapters[chapterIndex];
  const total = chapters.length;
  const pct = total > 0 ? Math.round(((chapterIndex + 1) / total) * 100) : 0;

  // Synchronise la progression au serveur (PATCH /v1/me/ebooks/{id}/progress).
  const lastSentRef = useRef<string | null>(null);
  useEffect(() => {
    if (!book || !hydrated || !id) return;
    const key = `${chapterIndex}:${pct}`;
    if (lastSentRef.current === key) return;
    const serverChapter = Math.min(
      Math.max(0, book.progressChapter ?? 0),
      Math.max(0, (book.chapters?.length ?? 0) - 1)
    );
    if (lastSentRef.current === null && chapterIndex === serverChapter) {
      lastSentRef.current = key;
      return;
    }
    lastSentRef.current = key;
    void apiClient
      .updateEbookProgress(id, { chapter: chapterIndex, pct, paragraph: 0 })
      .then((res) => {
        if (!res.ok) console.warn('[ebooks] progression non synchronisée:', res.error);
      });
  }, [book, hydrated, id, chapterIndex, pct]);

  const handleAddNote = async () => {
    const trimmed = newNoteText.trim();
    if (!id || !chapter || !trimmed || savingNote) return;
    setSavingNote(true);
    try {
      const res = await apiClient.addEbookNote(id, {
        chapter: chapterIndex,
        chapterTitle: chapter.title || t('ebooks.chapter', 'Chapitre {n}', { n: chapterIndex + 1 }),
        excerpt: '',
        note: trimmed,
      });
      if (!res.ok) throw new Error(res.error);
      setNewNoteText('');
      playHaptic('Success');
      await queryClient.invalidateQueries({ queryKey: ['ebook-notes'] });
      Toast.show(t('ebooks.note_added', 'Note enregistrée.'), 'success');
    } catch (err) {
      playHaptic('Error');
      Toast.show(
        err instanceof Error
          ? err.message
          : t('ebooks.note_add_error', 'Enregistrement impossible'),
        'error'
      );
    } finally {
      setSavingNote(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    if (!id || deletingNoteId) return;
    setDeletingNoteId(noteId);
    try {
      const res = await apiClient.deleteEbookNote(id, noteId);
      if (!res.ok) throw new Error(res.error);
      playHaptic('Success');
      await queryClient.invalidateQueries({ queryKey: ['ebook-notes'] });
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

  const exportOfflinePack = async () => {
    if (!id || exporting) return;
    playHaptic('Light');
    setExporting(true);
    try {
      const res = await apiClient.getEbookOfflinePack(id);
      if (!res.ok) {
        playHaptic('Error');
        Toast.show(res.error, 'error');
        return;
      }
      const file = new File(`qoe-ebook-${id}.json`);
      file.write(JSON.stringify(res.data, null, 2));
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, {
          mimeType: 'application/json',
          dialogTitle: t('ebooks.export_dialog_title', 'Livre exporté hors-ligne'),
        });
        playHaptic('Success');
        Toast.show(t('ebooks.export_success', 'Livre exporté.'), 'success');
      } else {
        Toast.show(
          t('ebooks.export_unsupported', 'Partage non disponible sur cet appareil'),
          'error'
        );
      }
    } catch (err) {
      playHaptic('Error');
      Toast.show(
        err instanceof Error ? err.message : t('ebooks.export_error', 'Export impossible'),
        'error'
      );
    } finally {
      setExporting(false);
    }
  };

  const headerRight = book ? (
    <NativeIconButton
      icon={<List size={20} color={palette.text} strokeWidth={2} />}
      accessibilityLabel={t('ebooks.chapters', 'Chapitres')}
      onPress={() => {
        playHaptic('Light');
        setChaptersOpen(true);
      }}
    />
  ) : undefined;

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <CustomSubHeader
        title={book?.title ?? t('ebooks.reader_title', 'Lecture')}
        subtitle={book?.author}
        rightComponent={headerRight}
      />

      {query.isPending ? (
        <NativeLoadingState label={t('common.loading', 'Chargement...')} />
      ) : query.isError ? (
        <NativeErrorState
          message={t('ebooks.reader_error', 'Impossible de charger ce livre')}
          onRetry={() => void query.refetch()}
          retryLabel={t('common.retry', 'Réessayer')}
        />
      ) : !book || !chapter ? (
        <NativeEmptyState
          icon={<BookOpen size={28} color={palette.primary} strokeWidth={1.85} />}
          message={t('ebooks.empty_book', 'Ce livre ne contient aucun chapitre.')}
        />
      ) : (
        <NativeScreen
          scroll
          edges={['bottom']}
          contentContainerStyle={[styles.content, { paddingTop: insets.top + 68 }]}
          padded
          scrollProps={{ keyboardShouldPersistTaps: 'handled' }}
        >
          <View style={styles.topMetaRow}>
            <NativeText variant="caption" tone="secondary" tabularNums>
              {total > 0
                ? `${t('ebooks.chapter_progress', 'Chapitre {current}/{total}', {
                    current: chapterIndex + 1,
                    total,
                  })} · ${pct} %`
                : ''}
            </NativeText>
            <NativeButton
              label={
                bookNotes.length > 0
                  ? t('ebooks.notes_count', 'Notes ({count})', { count: bookNotes.length })
                  : t('ebooks.notes', 'Notes')
              }
              variant="outline"
              size="sm"
              icon={<StickyNote size={15} color={palette.text} strokeWidth={1.85} />}
              onPress={() => {
                playHaptic('Light');
                setNotesOpen(true);
              }}
            />
          </View>

          <View style={[styles.progressTrack, { backgroundColor: palette.surfaceElevated }]}>
            <View
              style={[styles.progressFill, { backgroundColor: palette.primary, width: `${pct}%` }]}
            />
          </View>

          {chapter.title ? (
            <NativeText variant="editorialTitle" style={styles.chapterTitle}>
              {chapter.title}
            </NativeText>
          ) : null}

          <View style={styles.chapterBody}>
            <ArticleHtml html={chapter.html} fontScale={fontScale} />
          </View>

          <View style={styles.navRow}>
            <NativeButton
              label={t('ebooks.previous_chapter', 'Précédent')}
              onPress={() => {
                playHaptic('Selection');
                setChapterIndex((index) => Math.max(0, index - 1));
              }}
              disabled={chapterIndex <= 0}
              variant="secondary"
              size="md"
              icon={<ChevronLeft size={16} color={palette.text} strokeWidth={2} />}
              accessibilityLabel={t('ebooks.previous_chapter', 'Précédent')}
            />
            <NativeButton
              label={t('ebooks.next_chapter', 'Suivant')}
              onPress={() => {
                playHaptic('Selection');
                setChapterIndex((index) => Math.min(total - 1, index + 1));
              }}
              disabled={chapterIndex >= total - 1}
              variant="secondary"
              size="md"
              iconRight={<ChevronRight size={16} color={palette.text} strokeWidth={2} />}
              accessibilityLabel={t('ebooks.next_chapter', 'Suivant')}
            />
          </View>

          <NativeButton
            label={t('ebooks.export_offline', 'Exporter hors-ligne (Plus)')}
            onPress={() => void exportOfflinePack()}
            loading={exporting}
            variant="outline"
            size="md"
            fullWidth
            icon={<Download size={16} color={palette.text} strokeWidth={1.85} />}
            accessibilityLabel={t('ebooks.export_offline', 'Exporter hors-ligne (Plus)')}
          />
        </NativeScreen>
      )}

      <NativeSheet
        visible={chaptersOpen}
        title={t('ebooks.chapters', 'Chapitres')}
        subtitle={book?.title}
        onClose={() => setChaptersOpen(false)}
        showCancel
        cancelLabel={t('common.cancel', 'Annuler')}
        bottomInset={insets.bottom}
        groups={[
          {
            items: chapters.map((item, index) => ({
              key: `chapter-${index}`,
              label: item.title || `${t('ebooks.chapter', 'Chapitre {n}', { n: index + 1 })}`,
              icon: BookOpen,
              right:
                index === chapterIndex ? (
                  <NativeBadge label={t('ebooks.current', 'En cours')} tone="brand" size="sm" />
                ) : undefined,
              onPress: () => {
                playHaptic('Selection');
                setChapterIndex(index);
                setChaptersOpen(false);
              },
            })),
          },
        ]}
      />

      <NativeSheet
        visible={notesOpen}
        title={t('ebooks.notes_sheet_title', 'Notes du livre')}
        subtitle={chapter?.title || book?.title}
        onClose={() => setNotesOpen(false)}
        bottomInset={insets.bottom}
      >
        <View style={styles.notesSheetBody}>
          <NativeTextField
            label={t('ebooks.add_note_label', 'Nouvelle note sur ce chapitre')}
            value={newNoteText}
            onChangeText={setNewNoteText}
            placeholder={t('ebooks.add_note_placeholder', 'Écrivez une réflexion ou un repère…')}
            multiline
            editable={!savingNote}
          />
          <NativeButton
            label={t('ebooks.save_note', 'Ajouter la note')}
            variant="primary"
            size="md"
            fullWidth
            loading={savingNote}
            disabled={!newNoteText.trim()}
            icon={<Plus size={16} color={palette.onPrimary} strokeWidth={2.2} />}
            onPress={() => void handleAddNote()}
          />

          {bookNotes.length === 0 ? (
            <NativeEmptyState
              compact
              message={t('ebooks.notes_empty_book', 'Aucune note pour ce livre.')}
            />
          ) : (
            <View style={styles.notesList}>
              {bookNotes.map((note) => (
                <NativeCard key={note.id} variant="outlined" padding="sm" style={styles.noteItem}>
                  <View style={styles.noteItemHeader}>
                    <NativeBadge
                      label={
                        note.chapterTitle ||
                        t('ebooks.chapter', 'Chapitre {n}', { n: note.chapterIndex + 1 })
                      }
                      tone="outline"
                      size="sm"
                    />
                    <NativeIconButton
                      icon={<Trash2 size={15} color={palette.destructive} strokeWidth={1.85} />}
                      accessibilityLabel={t('ebooks.delete_note', 'Supprimer la note')}
                      disabled={deletingNoteId === note.id}
                      onPress={() => void handleDeleteNote(note.id)}
                    />
                  </View>
                  <NativeText variant="footnote">{note.note}</NativeText>
                </NativeCard>
              ))}
            </View>
          )}
        </View>
      </NativeSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    paddingBottom: Spacing.xl,
    gap: Spacing.three,
  },
  topMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  progressTrack: {
    height: 3,
    borderRadius: 1.5,
    overflow: 'hidden',
  },
  progressFill: {
    height: 3,
    borderRadius: 1.5,
  },
  chapterTitle: {
    marginTop: Spacing.one,
  },
  chapterBody: {
    marginTop: Spacing.two,
  },
  navRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.two,
    marginTop: Spacing.four,
  },
  notesSheetBody: {
    gap: Spacing.two,
    paddingHorizontal: 4,
    paddingBottom: Spacing.two,
  },
  notesList: {
    gap: Spacing.two,
    marginTop: Spacing.one,
  },
  noteItem: {
    gap: 6,
  },
  noteItemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
