// =====================================================================
// 🎯 highlight-hit.ts — Ancrage & hit-test partagés iOS ↔ Android
// =====================================================================
// Logique pure partagée entre `NativeArticleBody.ios.tsx` et
// `NativeArticleBody.android.tsx` :
//   - Construction des plages UTF-16 par surlignage (sans fusion, afin
//     d'identifier le surlignage précis touché) ;
//   - Résolution d'un caret UTF-16 vers un surlignage ;
//   - Estimation géométrique (x, y) pour Android lorsque `ArticleTextView`
//     ne remonte pas d'événement de caret sur un tap court.
// =====================================================================

import type { HighlightLike } from '../html-blocks-core';
import { canonicalToDisplayCpRange, cpToUtf16, type ArticleTextModel } from './article-text';
import type { ParagraphLayout } from './attributed';

export interface HighlightUtf16Range {
  hl: HighlightLike;
  start: number;
  end: number;
}

export interface TextLineMetric {
  x: number;
  y: number;
  width: number;
  height: number;
  start: number;
  end: number;
}

export const EDITORIAL_FONT_SIZE = 17.5;
export const EDITORIAL_LINE_HEIGHT = 28.5;

const HEADING_SCALE: Record<ParagraphLayout['kind'], number> = {
  h1: 1.5,
  h2: 1.28,
  h3: 1.14,
  h4: 1.05,
  p: 1,
  blockquote: 1,
  code: 0.94,
  list: 1,
};

/**
 * Résout la famille typographique éditoriale **Newsreader** selon la graisse
 * et la plateforme (cohérence stricte avec `NativeText` de `@qoe/ui/native`).
 * Module pur sans import `react-native` pour rester testable en Node.
 */
export function resolveEditorialFontFamily(
  options: {
    bold?: boolean;
    italic?: boolean;
    mono?: boolean;
    family?: 'serif' | 'sans';
  },
  platformOS: string = 'ios'
): string | undefined {
  if (options.mono) {
    if (platformOS === 'ios') return 'Menlo';
    if (platformOS === 'android') return 'monospace';
    return 'ui-monospace, SFMono-Regular, Menlo, monospace';
  }

  if (options.family === 'sans') {
    if (platformOS === 'web') {
      return 'ui-sans-serif, system-ui, -apple-system, sans-serif';
    }
    return undefined;
  }

  if (platformOS === 'web') {
    return '"Newsreader", ui-serif, Georgia, serif';
  }

  if (options.bold) return 'Newsreader_700Bold';
  if (options.italic) return 'Newsreader_400Regular_Italic';
  return 'Newsreader_400Regular';
}

/**
 * Calcule les plages UTF-16 de chaque surlignage ancré sur le document courant.
 * Les surlignages sans ancres canoniques ou dont le `contentSha` diverge sont ignorés.
 */
export function buildHighlightRanges(
  model: ArticleTextModel,
  highlights: (HighlightLike | null | undefined)[] | undefined
): HighlightUtf16Range[] {
  const out: HighlightUtf16Range[] = [];
  for (const h of highlights ?? []) {
    if (!h) continue;
    if (typeof h.canonicalStart !== 'number' || typeof h.canonicalEnd !== 'number') continue;
    if (h.contentSha && h.contentSha !== model.doc.sha) continue;
    const range = canonicalToDisplayCpRange(model, h.canonicalStart, h.canonicalEnd);
    if (!range) continue;
    out.push({
      hl: h,
      start: cpToUtf16(model.text, range.startCp),
      end: cpToUtf16(model.text, range.endCp),
    });
  }
  return out;
}

/** Retourne le premier surlignage recouvrant l'offset UTF-16 `caret`, ou `null`. */
export function findHighlightByCaret(
  ranges: readonly HighlightUtf16Range[],
  caret: number
): HighlightUtf16Range | null {
  if (!Number.isFinite(caret) || caret < 0) return null;
  return ranges.find((r) => caret >= r.start && caret < r.end) ?? null;
}

/** Calcule le point d'ancrage (x, y) d'une position UTF-16 à partir des lignes mesurées. */
export function resolveTextPoint(
  lines: readonly TextLineMetric[],
  offsetStart: number,
  offsetEnd: number,
  contentWidth: number,
  lineHeight: number
): { x: number; y: number } {
  let yCenter = 0;
  let xCenter = contentWidth / 2;

  for (const line of lines) {
    if (offsetStart >= line.start && offsetStart <= line.end) {
      yCenter = line.y + line.height / 2;
      const lineLen = Math.max(1, line.end - line.start);
      const selStartInLine = Math.max(0, offsetStart - line.start);
      const selEndInLine = Math.min(lineLen, Math.max(offsetStart, offsetEnd) - line.start);
      const midRatio = (selStartInLine + selEndInLine) / (2 * lineLen);
      xCenter = line.x + midRatio * line.width;
      break;
    }
  }

  if (yCenter === 0) {
    if (lines.length > 0) {
      const totalChars = Math.max(1, lines[lines.length - 1]?.end ?? 1);
      const totalHeight = lines.length * lineHeight;
      yCenter = Math.min(
        (offsetStart / totalChars) * totalHeight,
        Math.max(lineHeight / 2, totalHeight - lineHeight / 2)
      );
    } else {
      const approxCharsPerLine = Math.max(20, Math.floor(contentWidth / 9));
      yCenter = Math.floor(offsetStart / approxCharsPerLine) * lineHeight + lineHeight / 2;
    }
  }

  return { x: xCenter, y: yCenter };
}

/**
 * Estime le surlignage sous un tap `(x, y)` (en dp relatifs à la vue texte)
 * lorsque le moteur natif Android ne fournit pas d'offset de caret sur tap court.
 * Prend en compte les échelles de titres `h1..h4` d'`ArticleTextView.kt`.
 */
export function estimateHighlightAtPoint(params: {
  text: string;
  paragraphs: readonly ParagraphLayout[];
  ranges: readonly HighlightUtf16Range[];
  x: number;
  y: number;
  contentWidth: number;
  fontSize: number;
  lineHeight: number;
}): { hl: HighlightLike; point: { x: number; y: number } } | null {
  const { text, paragraphs, ranges, x, y, contentWidth, fontSize, lineHeight } = params;
  if (ranges.length === 0 || contentWidth <= 0 || y < 0 || !text.length) return null;

  const avgCharWidth = Math.max(6, fontSize * 0.49);
  const safeWidth = Math.max(80, contentWidth);

  let cursorY = 0;
  for (const paragraph of paragraphs) {
    const scale = HEADING_SCALE[paragraph.kind] ?? 1;
    const pFontSize = fontSize * scale;
    const pLineHeight = lineHeight * (scale > 1 ? Math.min(scale, 1.32) : 1);
    const pAvgCharWidth = Math.max(6, pFontSize * 0.49);
    const charsPerLine = Math.max(12, Math.floor(safeWidth / pAvgCharWidth));

    const slice = text.slice(paragraph.start, paragraph.end);
    const rawLines = slice.split('\n');
    let localOffset = paragraph.start;

    for (let i = 0; i < rawLines.length; i++) {
      const rawLine = rawLines[i] ?? '';
      const lineCount = Math.max(1, Math.ceil(rawLine.length / charsPerLine));
      const blockHeight = lineCount * pLineHeight;

      if (y >= cursorY && y < cursorY + blockHeight) {
        const visualLineIdx = Math.min(
          lineCount - 1,
          Math.max(0, Math.floor((y - cursorY) / pLineHeight))
        );
        const col = Math.min(
          charsPerLine - 1,
          Math.max(0, Math.round(x / (pAvgCharWidth || avgCharWidth)))
        );
        const approxOffset = Math.min(
          paragraph.end,
          localOffset + visualLineIdx * charsPerLine + col
        );
        const hit = findHighlightByCaret(ranges, approxOffset);
        if (hit) {
          return { hl: hit.hl, point: { x, y } };
        }
        return null;
      }

      cursorY += blockHeight;
      localOffset += rawLine.length + (i < rawLines.length - 1 ? 1 : 0);
    }
  }

  return null;
}
