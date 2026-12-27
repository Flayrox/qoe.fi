// =====================================================================
// 🍏 NativeArticleBody.ios.tsx — Rendu Natif iOS Haute Fidélité (Newsreader)
// =====================================================================
// Rendu haute performance du document canonique dans UITextView natif :
//   - Modèle continu partagé C1 (article-text.ts) ;
//   - Runs homogènes calculés par attributed.ts (gras, italique, mono, marques) ;
//   - Typographie éditoriale Newsreader (100 % opaque, zéro verre) ;
//   - Sélection native (loupe, poignées, menu système iOS) ;
//   - Tap court sur un <mark> → onHighlightPress (helper partagé iOS/Android).
// =====================================================================

import { UITextView, type SelectionChangeEvent } from '@bsky.app/react-native-uitextview';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  Platform,
  StyleSheet,
  View,
  useWindowDimensions,
  type TextLayoutEvent,
  type ViewInstance,
} from 'react-native';

import { useNativeTheme } from '@/components/ui';
import { HIGHLIGHT_INK_ARGB } from '@/features/article/highlight-colors';

import { buildArticleText, canonicalToDisplayCpRange, cpToUtf16 } from './article-text';
import { buildPaintSpans, type PaintSpan } from './attributed';
import {
  EDITORIAL_FONT_SIZE,
  EDITORIAL_LINE_HEIGHT,
  buildHighlightRanges,
  findHighlightByCaret,
  resolveEditorialFontFamily,
  resolveTextPoint,
  type TextLineMetric,
} from './highlight-hit';
import { buildColoredNativeMarks } from './marks';
import { nativeSelectionToInfo } from './selection';
import type { NativeArticleBodyProps } from './NativeArticleBody.types';

/** ARGB int -> "rgba(r, g, b, a)" pour les styles RN de UITextView. */
function argbToRgba(argb: number): string {
  const a = ((argb >>> 24) & 0xff) / 255;
  const r = (argb >>> 16) & 0xff;
  const g = (argb >>> 8) & 0xff;
  const b = argb & 0xff;
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
}

function spanStyle(
  s: PaintSpan,
  linkColor: string,
  officialUnderlineColor: string,
  fontSize: number,
  lineHeight: number,
  family: 'serif' | 'sans'
): object {
  const fontFamily = resolveEditorialFontFamily(
    {
      bold: s.bold,
      italic: s.italic,
      mono: s.mono,
      family,
    },
    Platform.OS
  );

  return [
    styles.run,
    fontFamily ? { fontSize, lineHeight, fontFamily } : { fontSize, lineHeight },
    s.bold && styles.bold,
    s.italic && styles.italic,
    s.underline && !s.link
      ? {
          textDecorationLine: 'underline',
          textDecorationColor: officialUnderlineColor,
        }
      : null,
    s.link && { textDecorationLine: 'underline', color: linkColor },
    s.mono && styles.mono,
    s.bg != null ? { backgroundColor: argbToRgba(s.bg) } : null,
  ];
}

export function NativeArticleBodyIOS({
  document,
  fontScale = 1,
  fontFamily = 'serif',
  lineHeightMultiplier = 1.65,
  textColorOverride,
  highlightInks,
  includeDocumentOfficialMarks = true,
  highlights = [],
  onSelect,
  onHighlightPress,
  spotlight,
  onSpotlightMeasured,
}: NativeArticleBodyProps) {
  const { palette } = useNativeTheme();
  const { width: screenWidth } = useWindowDimensions();
  const contentWidth = Math.max(0, screenWidth - 32);
  const fontSize = Math.round(EDITORIAL_FONT_SIZE * fontScale * 10) / 10;
  const lineHeight = Math.round(EDITORIAL_FONT_SIZE * lineHeightMultiplier * fontScale);
  const linesRef = useRef<TextLineMetric[]>([]);
  const containerRef = useRef<ViewInstance | null>(null);
  const lastSpotlightKeyRef = useRef<string | null>(null);

  // 1. Modèle continu depuis le document canonique
  const model = useMemo(() => buildArticleText(document), [document]);
  const text = model.text;

  // 2. Marques unifiées (surlignages officiels, privés, publics, encres locales, spotlight)
  const coloredMarks = useMemo(
    () =>
      buildColoredNativeMarks(
        model,
        {
          highlights,
          spotlight,
          includeDocumentOfficialMarks,
        },
        highlightInks,
        HIGHLIGHT_INK_ARGB
      ),
    [model, highlights, spotlight, includeDocumentOfficialMarks, highlightInks]
  );

  // 3. Runs homogènes prêts pour UITextView
  const spans = useMemo(() => buildPaintSpans(model, coloredMarks), [model, coloredMarks]);

  // 3-bis. Plages UTF-16 par surlignage (tap sur un <mark> → menu d'actions)
  const highlightRanges = useMemo(
    () => buildHighlightRanges(model, highlights),
    [highlights, model]
  );

  const handleTextLayout = useCallback(
    (e: TextLayoutEvent) => {
      let offset = 0;
      linesRef.current = (e.nativeEvent.lines ?? []).map((l: any, idx: number) => {
        const lineText = typeof l === 'string' ? l : (l?.text ?? '');
        const len = lineText.length;
        const start = offset;
        const end = offset + len;
        offset = end;
        return {
          x: typeof l === 'object' && l && typeof l.x === 'number' ? l.x : 0,
          width: typeof l === 'object' && l && typeof l.width === 'number' ? l.width : contentWidth,
          y: typeof l === 'object' && l && typeof l.y === 'number' ? l.y : idx * lineHeight,
          height:
            typeof l === 'object' && l && typeof l.height === 'number' ? l.height : lineHeight,
          start,
          end,
        };
      });
    },
    [contentWidth, lineHeight]
  );

  // 3-ter. Mesure spotlight sur iOS pour scrollTo précis depuis les annotations / citations.
  const spotlightStart = spotlight?.start ?? null;
  const spotlightEnd = spotlight?.end ?? null;
  const spotlightSha = spotlight?.sha ?? null;

  useEffect(() => {
    if (spotlightStart === null || spotlightEnd === null || !spotlightSha || !onSpotlightMeasured) {
      lastSpotlightKeyRef.current = null;
      return;
    }
    if (spotlightSha !== model.doc.sha) return;
    const key = `${spotlightSha}:${spotlightStart}:${spotlightEnd}`;
    if (lastSpotlightKeyRef.current === key) return;
    const range = canonicalToDisplayCpRange(model, spotlightStart, spotlightEnd);
    if (!range) return;
    const utf16Start = cpToUtf16(model.text, range.startCp);
    const utf16End = cpToUtf16(model.text, range.endCp);

    const timer = setTimeout(() => {
      const node = containerRef.current;
      if (!node || typeof node.measureInWindow !== 'function') return;
      const point = resolveTextPoint(
        linesRef.current,
        utf16Start,
        utf16End,
        contentWidth,
        lineHeight
      );
      node.measureInWindow((_x: number, winY: number) => {
        lastSpotlightKeyRef.current = key;
        onSpotlightMeasured(winY + point.y);
      });
    }, 60);

    return () => clearTimeout(timer);
  }, [
    spotlightStart,
    spotlightEnd,
    spotlightSha,
    model,
    contentWidth,
    lineHeight,
    onSpotlightMeasured,
  ]);

  // 4. Gestion de la sélection native iOS et du tap sur surlignage
  const handleSelectionChange = useCallback(
    (e: SelectionChangeEvent) => {
      const { start, end } = e.nativeEvent;
      if (start === end || start < 0 || end <= start) {
        const hit = findHighlightByCaret(highlightRanges, start);
        if (hit) {
          const point = resolveTextPoint(linesRef.current, start, start, contentWidth, lineHeight);
          onHighlightPress?.(hit.hl, point);
          return;
        }
        onSelect(null);
        return;
      }

      const info = nativeSelectionToInfo(model, start, end);
      if (!info) {
        onSelect(null);
        return;
      }

      const point = resolveTextPoint(linesRef.current, start, end, contentWidth, lineHeight);

      onSelect({
        index: info.index,
        text: info.text,
        y: point.y,
        x: point.x,
        from: '',
        to: '',
        canonicalStart: info.canonicalStart,
        canonicalEnd: info.canonicalEnd,
      });
    },
    [contentWidth, model, onSelect, onHighlightPress, highlightRanges, lineHeight]
  );

  const bodyFontFamily = resolveEditorialFontFamily({ family: fontFamily }, Platform.OS);
  const resolvedTextColor = textColorOverride ?? palette.text;

  return (
    <View ref={containerRef} style={styles.container} collapsable={false}>
      <UITextView
        uiTextView
        selectable
        selectionColor={palette.primary}
        onSelectionChange={handleSelectionChange}
        onTextLayout={handleTextLayout}
        style={[
          styles.article,
          bodyFontFamily
            ? {
                color: resolvedTextColor,
                fontFamily: bodyFontFamily,
                fontSize,
                lineHeight,
                width: contentWidth,
                maxWidth: contentWidth,
              }
            : {
                color: resolvedTextColor,
                fontSize,
                lineHeight,
                width: contentWidth,
                maxWidth: contentWidth,
              },
        ]}
      >
        {spans.map((s, i) => (
          <UITextView
            key={i}
            style={spanStyle(s, palette.link, palette.primary, fontSize, lineHeight, fontFamily)}
          >
            {text.slice(s.start, s.end)}
          </UITextView>
        ))}
      </UITextView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  article: {
    fontSize: EDITORIAL_FONT_SIZE,
    lineHeight: EDITORIAL_LINE_HEIGHT,
  },
  run: {
    fontSize: EDITORIAL_FONT_SIZE,
    lineHeight: EDITORIAL_LINE_HEIGHT,
  },
  bold: {
    fontWeight: '700',
  },
  italic: {
    fontStyle: 'italic',
  },
  underline: {
    textDecorationLine: 'underline',
  },
  mono: {
    fontSize: 14.5,
  },
});
