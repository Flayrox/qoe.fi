// =====================================================================
// 📖 EbookReaderScreen — Lecture d'un EPUB personnel (GET /v1/me/ebooks/{id})
// =====================================================================
// Un chapitre à la fois, rendu par le moteur HTML existant des articles
// (ArticleHtml : les chapitres Go sont déjà du HTML strict allowlisté).
// Export hors-ligne : GET /v1/me/ebooks/{id}/offline-pack (Plus) écrit en
// JSON puis partagé via expo-sharing, comme l'export de données.
// =====================================================================

import { useQuery } from '@tanstack/react-query';
import { File } from 'expo-file-system';
import { useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ArticleHtml } from '@/components/article/html-blocks';
import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  ActionSheet,
  NativeButton,
  NativeEmptyState,
  NativeErrorState,
  NativeIconButton,
  NativeLoadingState,
  NativeScreen,
  NativeText,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useUserSettings } from '@/hooks/use-user-settings';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';
import { normalizeFontScale } from '@/lib/typography';

export function EbookReaderScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const id = typeof params.id === 'string' ? params.id : '';
  const { palette } = useNativeTheme();
  const { data: userSettings } = useUserSettings();
  const fontScale = normalizeFontScale(userSettings?.fontScale);

  const [chapterIndex, setChapterIndex] = useState(0);
  const [hydrated, setHydrated] = useState(false);
  const [chaptersOpen, setChaptersOpen] = useState(false);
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

  const book = query.data ?? null;
  const chapters = book?.chapters ?? [];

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

  // Synchronise la progression au serveur (PATCH /v1/me/ebooks/{id}/progress)
  // à chaque changement de chapitre, sans bloquer la lecture. Le premier
  // affichage n'envoie rien si le chapitre correspond déjà à la progression.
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

  const exportOfflinePack = async () => {
    if (!id || exporting) return;
    setExporting(true);
    try {
      const res = await apiClient.getEbookOfflinePack(id);
      if (!res.ok) {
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
        Toast.show(t('ebooks.export_success', 'Livre exporté.'), 'success');
      } else {
        Toast.show(
          t('ebooks.export_unsupported', 'Partage non disponible sur cet appareil'),
          'error'
        );
      }
    } catch (err) {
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
      icon={
        <SymbolView
          name={{ ios: 'list.bullet', android: 'list', web: 'list' }}
          size={20}
          tintColor={palette.text}
          weight="regular"
        />
      }
      accessibilityLabel={t('ebooks.chapters', 'Chapitres')}
      onPress={() => setChaptersOpen(true)}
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
          message={t('ebooks.empty_book', 'Ce livre ne contient aucun chapitre.')}
        />
      ) : (
        <NativeScreen
          scroll
          edges={['bottom']}
          contentContainerStyle={styles.content}
          padded
          scrollProps={{ keyboardShouldPersistTaps: 'handled' }}
        >
          <NativeText variant="caption" tone="secondary">
            {total > 0
              ? `${t('ebooks.chapter_progress', 'Chapitre {current}/{total}', {
                  current: chapterIndex + 1,
                  total,
                })} · ${pct} %`
              : ''}
          </NativeText>
          {chapter.title ? (
            <NativeText variant="heading" style={styles.chapterTitle}>
              {chapter.title}
            </NativeText>
          ) : null}
          <View style={styles.chapterBody}>
            <ArticleHtml html={chapter.html} fontScale={fontScale} />
          </View>
          <View style={styles.navRow}>
            <NativeButton
              label={t('ebooks.previous_chapter', 'Précédent')}
              onPress={() => setChapterIndex((index) => Math.max(0, index - 1))}
              disabled={chapterIndex <= 0}
              variant="secondary"
              size="md"
              accessibilityLabel={t('ebooks.previous_chapter', 'Précédent')}
            />
            <NativeButton
              label={t('ebooks.next_chapter', 'Suivant')}
              onPress={() => setChapterIndex((index) => Math.min(total - 1, index + 1))}
              disabled={chapterIndex >= total - 1}
              variant="secondary"
              size="md"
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
            accessibilityLabel={t('ebooks.export_offline', 'Exporter hors-ligne (Plus)')}
          />
        </NativeScreen>
      )}
      <ActionSheet
        visible={chaptersOpen}
        title={t('ebooks.chapters', 'Chapitres')}
        onClose={() => setChaptersOpen(false)}
        groups={[
          {
            items: chapters.map((item, index) => ({
              key: `chapter-${index}`,
              label: item.title || `${t('ebooks.chapter', 'Chapitre {n}', { n: index + 1 })}`,
              icon: { ios: 'book', android: 'book', web: 'book' } as const,
              onPress: () => {
                setChapterIndex(index);
                setChaptersOpen(false);
              },
            })),
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    paddingTop: 115,
    paddingBottom: Spacing.xl,
    gap: Spacing.three,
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
});
