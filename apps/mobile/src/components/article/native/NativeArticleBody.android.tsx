// =====================================================================
// 🤖 NativeArticleBody.android.tsx — Rendu Natif Android (Parité iOS)
// =====================================================================
// Rendu haute performance du document canonique dans ArticleTextView natif :
//   - Modèle continu partagé C1 (article-text.ts) ;
//   - Spans & Layouts de paragraphes calculés par attributed.ts ;
//   - Tokens thème v2 (`useNativeTheme()` : `palette.text`, `palette.link`,
//     `palette.primary`) + métriques éditoriales Newsreader ;
//   - Sélection native → SelectionPopover ;
//   - Parité `onHighlightPress` avec `.ios.tsx` (caret natif si émis +
//     hit-test géométrique non bloquant via `Gesture.Tap`) ;
//   - Spotlight deep-link.
// =====================================================================

import { useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';

import { useNativeTheme } from '@/components/ui';
import { HIGHLIGHT_INK_ARGB } from '@/features/article/highlight-colors';

import {
  ArticleTextView,
  type ArticleTextViewContentHeight,
  type ArticleTextViewSelection,
  type ArticleTextViewSpotlightMeasured,
} from '../../../../modules/article-text-view/src';
import { buildArticleText, canonicalToDisplayCpRange, cpToUtf16 } from './article-text';
import { buildPaintSpans, buildParagraphLayouts } from './attributed';
import {
  EDITORIAL_FONT_SIZE,
  buildHighlightRanges,
  estimateHighlightAtPoint,
  findHighlightByCaret,
  resolveTextPoint,
} from './highlight-hit';
import { buildColoredNativeMarks } from './marks';
import { nativeSelectionToPopoverInfo } from './selection';
import type { NativeArticleBodyProps } from './NativeArticleBody.types';

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hp < 1) [r1, g1, b1] = [c, x, 0];
  else if (hp < 2) [r1, g1, b1] = [x, c, 0];
  else if (hp < 3) [r1, g1, b1] = [0, c, x];
  else if (hp < 4) [r1, g1, b1] = [0, x, c];
  else if (hp < 5) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  const m = l - c / 2;
  return [Math.round((r1 + m) * 255), Math.round((g1 + m) * 255), Math.round((b1 + m) * 255)];
}

function colorToArgb(input: string): number {
  const trimmed = input.trim();
  if (trimmed.startsWith('#')) {
    const clean = trimmed.slice(1);
    const expanded =
      clean.length === 3
        ? clean
            .split('')
            .map((ch) => ch + ch)
            .join('')
        : clean;
    const v = parseInt(expanded.slice(0, 6), 16);
    if (!Number.isNaN(v)) return 0xff000000 | v;
  }
  const rgba = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(trimmed);
  if (rgba) {
    const r = Math.min(255, Math.max(0, Number(rgba[1])));
    const g = Math.min(255, Math.max(0, Number(rgba[2])));
    const b = Math.min(255, Math.max(0, Number(rgba[3])));
    const a =
      rgba[4] !== undefined ? Math.round(Math.min(1, Math.max(0, Number(rgba[4]))) * 255) : 255;
    return ((a & 0xff) << 24) | ((r & 0xff) << 16) | ((g & 0xff) << 8) | (b & 0xff);
  }
  const hsla =
    /^hsla?\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%(?:\s*[,/]\s*([\d.]+))?\s*\)$/i.exec(
      trimmed
    );
  if (hsla) {
    const h = Number(hsla[1]);
    const s = Math.min(1, Math.max(0, Number(hsla[2]) / 100));
    const l = Math.min(1, Math.max(0, Number(hsla[3]) / 100));
    const a =
      hsla[4] !== undefined ? Math.round(Math.min(1, Math.max(0, Number(hsla[4]))) * 255) : 255;
    const [r, g, b] = hslToRgb(h, s, l);
    return ((a & 0xff) << 24) | ((r & 0xff) << 16) | ((g & 0xff) << 8) | (b & 0xff);
  }
  return 0xff09090b;
}

export function NativeArticleBodyAndroid({
  document,
  fontScale = 1,
  lineHeightMultiplier = 1.65,
  textColorOverride,
  highlightInks,
  includeDocumentOfficialMarks = true,
  highlights = [],
  selection,
  onSelect,
  onHighlightPress,
  spotlight,
  onSpotlightMeasured,
}: NativeArticleBodyProps) {
  const { palette } = useNativeTheme();
  const { width: screenWidth } = useWindowDimensions();
  const [contentHeight, setContentHeight] = useState<number | null>(null);

  const fontSize = Math.round(EDITORIAL_FONT_SIZE * fontScale * 10) / 10;
  const lineHeight = Math.round(EDITORIAL_FONT_SIZE * lineHeightMultiplier * fontScale);
  const measureWidth = Math.max(0, screenWidth - 32);

  // 1. Modèle continu depuis le document canonique
  const model = useMemo(() => buildArticleText(document), [document]);

  // 2. Marques (surlignages + encres locales + spotlight optionnel)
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

  // 3. Spans de styles inline et fond des marques (bg absent = -1 car Kotlin n'accepte pas null dans Map)
  const spans = useMemo(
    () =>
      buildPaintSpans(model, coloredMarks).map((s) => ({
        start: s.start,
        end: s.end,
        bold: s.bold,
        italic: s.italic,
        underline: s.underline,
        mono: s.mono,
        link: s.link,
        bg: s.bg ?? -1,
      })),
    [model, coloredMarks]
  );

  // 4. Paragraphes structurés (titres, citations, listes, code) sans valeurs null/undefined
  const paragraphLayouts = useMemo(() => buildParagraphLayouts(model), [model]);
  const paragraphs = useMemo(
    () =>
      paragraphLayouts.map((p) => {
        const o: {
          start: number;
          end: number;
          kind: (typeof p)['kind'];
          listItem?: boolean;
          orderedIndex?: number;
          markerText?: string;
        } = { start: p.start, end: p.end, kind: p.kind };
        if (p.listItem) {
          o.listItem = true;
          if (p.orderedIndex !== undefined) o.orderedIndex = p.orderedIndex;
          if (p.markerText) o.markerText = p.markerText;
        }
        return o;
      }),
    [paragraphLayouts]
  );

  // 4-bis. Plages UTF-16 par surlignage (parité tap-on-mark avec iOS)
  const highlightRanges = useMemo(
    () => buildHighlightRanges(model, highlights),
    [highlights, model]
  );

  // 5. Offset UTF-16 du spotlight pour la mesure native
  const spotlightUtf16Start = useMemo(() => {
    if (!spotlight || spotlight.sha !== document.sha) return -1;
    const r = canonicalToDisplayCpRange(model, spotlight.start, spotlight.end);
    if (!r) return -1;
    return cpToUtf16(model.text, r.startCp);
  }, [model, spotlight, document.sha]);

  // 6. Couleurs du thème v2 (ou papier Sépia/OLED) converties en ARGB pour Android
  const resolvedTextColor = textColorOverride ?? palette.text;
  const textColor = useMemo(() => colorToArgb(resolvedTextColor), [resolvedTextColor]);
  const linkColor = useMemo(() => colorToArgb(palette.link), [palette.link]);
  const selectionColor = useMemo(() => colorToArgb(palette.primary), [palette.primary]);

  // 7. Handlers natifs (sélection + caret hit-test sur surlignage)
  const handleSelectionChange = useCallback(
    (e: { nativeEvent: ArticleTextViewSelection }) => {
      const { location, length, y, x } = e.nativeEvent;
      if (location >= 0 && length === 0) {
        const hit = findHighlightByCaret(highlightRanges, location);
        if (hit) {
          const point =
            typeof y === 'number'
              ? { x: x ?? measureWidth / 2, y }
              : resolveTextPoint([], location, location, measureWidth, lineHeight);
          onHighlightPress?.(hit.hl, point);
          return;
        }
      }

      if (location < 0 || length <= 0) {
        // Ne pas écraser une sélection déjà active (focus déplacé vers le composer
        // ou tap sur un bouton de la popover).
        if (!selection) {
          onSelect(null);
        }
        return;
      }

      const info = nativeSelectionToPopoverInfo(model, location, location + length, y ?? 0, x);
      onSelect(info);
    },
    [model, onSelect, onHighlightPress, selection, highlightRanges, measureWidth, lineHeight]
  );

  const handleContentHeight = useCallback((e: { nativeEvent: ArticleTextViewContentHeight }) => {
    const h = e.nativeEvent.height;
    if (h > 0) {
      setContentHeight(Math.ceil(h));
    }
  }, []);

  const handleSpotlightMeasured = useCallback(
    (e: { nativeEvent: ArticleTextViewSpotlightMeasured }) => {
      const { y } = e.nativeEvent;
      if (onSpotlightMeasured) {
        onSpotlightMeasured(y);
      }
    },
    [onSpotlightMeasured]
  );

  // 8. Tap court non bloquant (Android ArticleTextView.kt n'émet pas encore
  //    d'offset de caret quand selStart === selEnd) : permet d'ouvrir
  //    HighlightActionsPopover au tap sur un <mark> sans perturber le drag
  //    de sélection native.
  const tapHandlerRef = useRef<(x: number, y: number) => void>(() => {});
  tapHandlerRef.current = (tapX: number, tapY: number) => {
    if (!onHighlightPress || highlightRanges.length === 0 || selection) return;
    const hit = estimateHighlightAtPoint({
      text: model.text,
      paragraphs: paragraphLayouts,
      ranges: highlightRanges,
      x: tapX,
      y: tapY,
      contentWidth: measureWidth,
      fontSize,
      lineHeight,
    });
    if (hit) {
      onHighlightPress(hit.hl, hit.point);
    }
  };

  const highlightTapGesture = useMemo(() => {
    const handleTapJS = (x: number, y: number) => tapHandlerRef.current(x, y);
    return Gesture.Tap()
      .maxDuration(220)
      .maxDistance(12)
      .enabled(Boolean(onHighlightPress && highlightRanges.length > 0))
      .onEnd((e, success) => {
        'worklet';
        if (success) {
          runOnJS(handleTapJS)(e.x, e.y);
        }
      });
  }, [onHighlightPress, highlightRanges.length]);

  const textView = (
    <ArticleTextView
      text={model.text}
      spans={spans}
      paragraphs={paragraphs}
      textColor={textColor}
      linkColor={linkColor}
      selectionColor={selectionColor}
      fontSize={fontSize}
      lineHeight={lineHeight}
      measureWidth={measureWidth}
      onSelectionChange={handleSelectionChange}
      onContentHeight={handleContentHeight}
      spotlightStart={spotlightUtf16Start}
      onSpotlightMeasured={handleSpotlightMeasured}
      style={[styles.textView, contentHeight ? { height: contentHeight } : { minHeight: 200 }]}
    />
  );

  return (
    <View style={styles.container}>
      {onHighlightPress && highlightRanges.length > 0 ? (
        <GestureDetector gesture={highlightTapGesture}>{textView}</GestureDetector>
      ) : (
        textView
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  textView: {
    width: '100%',
    backgroundColor: 'transparent',
  },
});
