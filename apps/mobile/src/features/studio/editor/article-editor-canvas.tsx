// =====================================================================
// ✍️ article-editor-canvas.tsx — Toile d'écriture éditoriale nue Newsreader
// =====================================================================
// Zéro boîte grise ni bordure orange autour du titre, du chapô ou du corps :
// typographie Newsreader plein cadre sur fond OLED / blanc pur, séparateur
// hairline discret et compteur mots / temps de lecture en direct.
// =====================================================================

import { useMemo } from 'react';
import {
  Platform,
  StyleSheet,
  TextInput,
  View,
  type TextInputSelectionChangeEvent,
} from 'react-native';

import { NATIVE_SPACING, NativeText, useNativeTheme } from '@/components/ui';
import type { TextSelection } from '@/features/studio/markdown-insert';
import { t } from '@/lib/i18n';

import { countArticleWords, estimateReadingMinutes } from './article-editor-helpers';

const EDITORIAL_TITLE_FONT =
  Platform.OS === 'web'
    ? '"Newsreader_700Bold", "Newsreader", ui-serif, Georgia, serif'
    : 'Newsreader_700Bold';

const EDITORIAL_SUBTITLE_FONT =
  Platform.OS === 'web'
    ? '"Newsreader_400Regular", "Newsreader", ui-serif, Georgia, serif'
    : 'Newsreader_400Regular';

export interface ArticleEditorCanvasProps {
  title: string;
  chapo: string;
  content: string;
  busy: boolean;
  forcedSelection?: TextSelection;
  onChangeTitle: (value: string) => void;
  onChangeChapo: (value: string) => void;
  onChangeContent: (value: string) => void;
  onSelectionChange: (event: TextInputSelectionChangeEvent) => void;
}

export function ArticleEditorCanvas({
  title,
  chapo,
  content,
  busy,
  forcedSelection,
  onChangeTitle,
  onChangeChapo,
  onChangeContent,
  onSelectionChange,
}: ArticleEditorCanvasProps) {
  const { palette } = useNativeTheme();
  const wordCount = useMemo(() => countArticleWords(content), [content]);
  const readingMinutes = useMemo(() => estimateReadingMinutes(wordCount), [wordCount]);

  return (
    <View style={styles.stack}>
      <TextInput
        value={title}
        onChangeText={onChangeTitle}
        placeholder={t('studio.field_title_placeholder', 'Titre de l’article…')}
        placeholderTextColor={palette.textTertiary}
        selectionColor={palette.primary}
        accessibilityLabel={t('studio.field_title', 'Titre')}
        multiline
        scrollEnabled={false}
        maxLength={300}
        editable={!busy}
        style={[styles.titleInput, { color: palette.text }]}
      />

      <TextInput
        value={chapo}
        onChangeText={onChangeChapo}
        placeholder={t('studio.field_chapo_placeholder', 'Ajouter un chapô ou résumé…')}
        placeholderTextColor={palette.textTertiary}
        selectionColor={palette.primary}
        accessibilityLabel={t('studio.field_chapo', 'Chapô')}
        multiline
        scrollEnabled={false}
        maxLength={320}
        editable={!busy}
        style={[styles.chapoInput, { color: palette.textSecondary }]}
      />

      <View style={styles.metaRow}>
        <View style={[styles.metaDivider, { backgroundColor: palette.border }]} />
        {wordCount > 0 ? (
          <NativeText variant="micro" tone="tertiary" tabularNums style={styles.metaLabel}>
            {t('studio.editor_stats', '{words} mots · {minutes} min', {
              words: wordCount,
              minutes: readingMinutes,
            })}
          </NativeText>
        ) : null}
      </View>

      <TextInput
        value={content}
        onChangeText={onChangeContent}
        onSelectionChange={onSelectionChange}
        selection={forcedSelection}
        placeholder={t(
          'studio.field_content_placeholder',
          'Commencez à écrire votre article en Markdown…'
        )}
        placeholderTextColor={palette.textTertiary}
        selectionColor={palette.primary}
        accessibilityLabel={t('studio.field_content', 'Corps (Markdown)')}
        multiline
        scrollEnabled={false}
        editable={!busy}
        style={[styles.bodyInput, { color: palette.text }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: NATIVE_SPACING.gutter,
  },
  titleInput: {
    fontFamily: EDITORIAL_TITLE_FONT,
    fontSize: 29,
    lineHeight: 36,
    letterSpacing: -0.4,
    paddingTop: 0,
    paddingBottom: 0,
    textAlignVertical: 'top',
  },
  chapoInput: {
    fontFamily: EDITORIAL_SUBTITLE_FONT,
    fontSize: 17.5,
    lineHeight: 25,
    letterSpacing: -0.1,
    paddingTop: 0,
    paddingBottom: 0,
    textAlignVertical: 'top',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.sm,
    paddingVertical: 4,
  },
  metaDivider: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  metaLabel: {
    flexShrink: 0,
  },
  bodyInput: {
    fontSize: 17,
    lineHeight: 27,
    minHeight: 320,
    paddingTop: 4,
    paddingBottom: 0,
    textAlignVertical: 'top',
  },
});
