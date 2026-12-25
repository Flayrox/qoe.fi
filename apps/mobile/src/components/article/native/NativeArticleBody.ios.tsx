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
import { useCallback, useMemo, useRef } from 'react';
import {
  Platform,
  StyleSheet,
  View,
  useWindowDimensions,
  type NativeSyntheticEvent,
  type TextLayoutEventData,
} from 'react-native';

import { useNativeTheme } from '@/components/ui';

import { buildArticleText } from './article-text';
import { buildPaintSpans, MARK_ARGB, type PaintSpan } from './attributed';
import {
  EDITORIAL_FONT_SIZE,
  EDITORIAL_LINE_HEIGHT,
  buildHighlightRanges,
  findHighlightByCaret,
  resolveEditorialFontFamily,
  resolveTextPoint,
  type TextLineMetric,
} from './highlight-hit';
import { buildNativeMarks } from './marks';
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

function spanStyle(s: PaintSpan, linkColor: string, fontSize: number, lineHeight: number): object {
  const fontFamily = resolveEditorialFontFamily(
    {
      bold: s.bold,
      italic: s.italic,
      mono: s.mono,
    },
    Platform.OS
  );

  return [
    styles.run,
    { fontSize, lineHeight, fontFamily },
    s.bold && styles.bold,
    s.italic && styles.italic,
    s.underline && styles.underline,
    s.link && { textDecorationLine: 'underline', color: linkColor },
    s.mono && styles.mono,
    s.bg != null ? { backgroundColor: argbToRgba(s.bg) } : null,
  ];
}

export function NativeArticleBodyIOS({
  document,
  fontScale = 1,
  highlights = [],
  onSelect,
  onHighlightPress,
  spotlight,
}: NativeArticleBodyProps) {
  const { palette } = useNativeTheme();
  const { width: screenWidth } = useWindowDimensions();
  const contentWidth = Math.max(0, screenWidth - 32);
  const fontSize = Math.round(EDITORIAL_FONT_SIZE * fontScale * 10) / 10;
  const lineHeight = Math.round(EDITORIAL_LINE_HEIGHT * fontScale);
  const linesRef = useRef<TextLineMetric[]>([]);

  // 1. Modèle continu depuis le document canonique
  const model = useMemo(() => buildArticleText(document), [document]);
  const text = model.text;

  // 2. Marques unifiées (surlignages officiels, privés, publics, spotlight)
  const coloredMarks = useMemo(() => {
    const nativeMarks = buildNativeMarks(model, {
      highlights,
      spotlight,
    });
    return nativeMarks.map((m) => ({
      startCp: m.startCp,
      endCp: m.endCp,
      color: MARK_ARGB[m.kind] ?? 0,
    }));
  }, [model, highlights, spotlight]);

  // 3. Runs homogènes prêts pour UITextView
  const spans = useMemo(() => buildPaintSpans(model, coloredMarks), [model, coloredMarks]);

  // 3-bis. Plages UTF-16 par surlignage (tap sur un <mark> → menu d'actions)
  const highlightRanges = useMemo(
    () => buildHighlightRanges(model, highlights),
    [highlights, model]
  );

  const handleTextLayout = useCallback(
    (e: NativeSyntheticEvent<TextLayoutEventData>) => {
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

  const bodyFontFamily = resolveEditorialFontFamily({}, Platform.OS);

  return (
    <View style={styles.container}>
      <UITextView
        uiTextView
        selectable
        selectionColor={palette.primary}
        onSelectionChange={handleSelectionChange}
        onTextLayout={handleTextLayout}
        style={[
          styles.article,
          {
            color: palette.text,
            fontFamily: bodyFontFamily,
            fontSize,
            lineHeight,
            width: contentWidth,
            maxWidth: contentWidth,
          },
        ]}
      >
        {spans.map((s, i) => (
          <UITextView key={i} style={spanStyle(s, palette.link, fontSize, lineHeight)}>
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
