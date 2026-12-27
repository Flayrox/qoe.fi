// =====================================================================
// 👁️ article-markdown-preview.tsx — Aperçu éditorial Newsreader
// =====================================================================

import { Image } from 'expo-image';
import { useMemo } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { ArticleHtml } from '@/components/article/html-blocks';
import { NATIVE_RADII, NATIVE_SPACING, NativeText, useNativeTheme } from '@/components/ui';
import {
  parseMarkdownInlineSpans,
  parseMarkdownPreviewBlocks,
} from '@/features/studio/markdown-insert';
import { t } from '@/lib/i18n';

function looksLikeHtml(value: string): boolean {
  return /<\s*(p|h[1-6]|ul|ol|li|blockquote|strong|em|img|a|pre|code|br)\b/i.test(value);
}

const EDITORIAL_TITLE_FONT =
  Platform.OS === 'web'
    ? '"Newsreader_700Bold", "Newsreader", ui-serif, Georgia, serif'
    : 'Newsreader_700Bold';

function MarkdownInlineText({
  text,
  variant = 'editorialBody',
  italic = false,
}: {
  text: string;
  variant?: 'editorialBody' | 'editorialQuote' | 'body';
  italic?: boolean;
}) {
  const { palette } = useNativeTheme();
  const spans = useMemo(() => parseMarkdownInlineSpans(text), [text]);
  return (
    <NativeText variant={variant} italic={italic}>
      {spans.map((span, idx) => {
        if (span.bold) {
          return (
            <NativeText key={idx} variant={variant} italic={italic} style={styles.mdBold}>
              {span.text}
            </NativeText>
          );
        }
        if (span.italic) {
          return (
            <NativeText key={idx} variant={variant} italic>
              {span.text}
            </NativeText>
          );
        }
        if (span.code) {
          return (
            <NativeText
              key={idx}
              variant="code"
              color={palette.text}
              style={[styles.mdCode, { backgroundColor: palette.surfaceElevated }]}
            >
              {span.text}
            </NativeText>
          );
        }
        if (span.link) {
          return (
            <NativeText key={idx} variant={variant} color={palette.link} style={styles.mdLink}>
              {span.text}
            </NativeText>
          );
        }
        return span.text;
      })}
    </NativeText>
  );
}

export function MarkdownPreview({
  title,
  chapo,
  content,
  imageUrl,
}: {
  title: string;
  chapo: string;
  content: string;
  imageUrl: string | null;
}) {
  const { palette } = useNativeTheme();
  const isHtml = useMemo(() => looksLikeHtml(content), [content]);
  const blocks = useMemo(
    () => (isHtml ? [] : parseMarkdownPreviewBlocks(content)),
    [content, isHtml]
  );

  return (
    <View style={styles.previewWrap}>
      {imageUrl ? (
        <Image
          source={{ uri: imageUrl }}
          style={[styles.previewCover, { borderColor: palette.border }]}
          contentFit="cover"
          accessibilityLabel={t('studio.cover_title', 'Image de couverture')}
        />
      ) : null}

      <NativeText variant="editorialHero" tone={title.trim() ? 'default' : 'tertiary'}>
        {title.trim() || t('studio.preview_untitled', 'Sans titre')}
      </NativeText>

      {chapo.trim() ? (
        <NativeText variant="editorialSubtitle" tone="secondary">
          {chapo.trim()}
        </NativeText>
      ) : null}

      <View style={[styles.previewDivider, { backgroundColor: palette.border }]} />

      {isHtml ? (
        <ArticleHtml html={content} selection={null} onSelect={() => {}} />
      ) : blocks.length === 0 ? (
        <NativeText variant="editorialBody" tone="tertiary">
          {t('studio.preview_empty', 'Aucun contenu à prévisualiser pour l’instant.')}
        </NativeText>
      ) : (
        <View style={styles.previewBlocks}>
          {blocks.map((block, index) => {
            if (block.type === 'heading') {
              const variant =
                block.level === 1
                  ? 'editorialHero'
                  : block.level === 2
                    ? 'editorialTitle'
                    : 'editorialSubtitle';
              return (
                <NativeText key={`md-h-${index}`} variant={variant} style={styles.mdHeading}>
                  {block.text}
                </NativeText>
              );
            }
            if (block.type === 'quote') {
              return (
                <View
                  key={`md-q-${index}`}
                  style={[styles.mdQuote, { borderLeftColor: palette.primary }]}
                >
                  <MarkdownInlineText text={block.text} variant="editorialQuote" italic />
                </View>
              );
            }
            if (block.type === 'list') {
              return (
                <View key={`md-l-${index}`} style={styles.mdList}>
                  {block.items.map((item, itemIdx) => (
                    <View key={`md-li-${index}-${itemIdx}`} style={styles.mdListItem}>
                      <NativeText variant="editorialBody" tone="brand">
                        •
                      </NativeText>
                      <View style={styles.flex}>
                        <MarkdownInlineText text={item} />
                      </View>
                    </View>
                  ))}
                </View>
              );
            }
            if (block.type === 'image') {
              return (
                <View key={`md-i-${index}`} style={styles.mdImageWrap}>
                  <Image
                    source={{ uri: block.url }}
                    style={[styles.mdImage, { borderColor: palette.border }]}
                    contentFit="cover"
                    accessibilityLabel={block.alt || t('studio.cover_title', 'Image')}
                  />
                  {block.alt ? (
                    <NativeText variant="caption" tone="secondary" align="center">
                      {block.alt}
                    </NativeText>
                  ) : null}
                </View>
              );
            }
            return <MarkdownInlineText key={`md-p-${index}`} text={block.text} />;
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  previewWrap: {
    gap: NATIVE_SPACING.gutter,
    paddingTop: NATIVE_SPACING.xs,
  },
  previewCover: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: NATIVE_RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  previewDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: NATIVE_SPACING.xs,
  },
  previewBlocks: {
    gap: NATIVE_SPACING.gutter,
  },
  mdHeading: {
    marginTop: NATIVE_SPACING.xs,
  },
  mdBold: {
    fontFamily: EDITORIAL_TITLE_FONT,
  },
  mdCode: {
    paddingHorizontal: 4,
    borderRadius: 4,
  },
  mdLink: {
    textDecorationLine: 'underline',
  },
  mdQuote: {
    borderLeftWidth: 3,
    paddingLeft: NATIVE_SPACING.gutter,
    paddingVertical: 2,
  },
  mdList: {
    gap: 6,
  },
  mdListItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  mdImageWrap: {
    gap: 6,
  },
  mdImage: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: NATIVE_RADII.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
