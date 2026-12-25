import { describe, expect, it } from 'vitest';

import { buildArticleText } from './article-text';
import { buildParagraphLayouts } from './attributed';
import { DEMO_DOC, DEMO_PUBLIC_HIGHLIGHT } from './demo-doc';
import {
  buildHighlightRanges,
  estimateHighlightAtPoint,
  findHighlightByCaret,
  resolveEditorialFontFamily,
  resolveTextPoint,
} from './highlight-hit';

describe('highlight-hit', () => {
  it('filtre les surlignages par contentSha et construit les plages UTF-16', () => {
    const model = buildArticleText(DEMO_DOC);
    const demoHl = { ...DEMO_PUBLIC_HIGHLIGHT, id: 'hl-public-demo' };
    const ranges = buildHighlightRanges(model, [
      demoHl,
      {
        id: 'hl-stale',
        text: 'obsolète',
        canonicalStart: 0,
        canonicalEnd: 8,
        contentSha: 'sha-obsolete',
      },
      {
        id: 'hl-no-anchor',
        text: 'sans ancre',
      },
    ]);

    expect(ranges).toHaveLength(1);
    expect(ranges[0]?.hl.id).toBe(demoHl.id);
    expect(findHighlightByCaret(ranges, ranges[0]!.start + 2)?.hl.id).toBe(demoHl.id);
    expect(findHighlightByCaret(ranges, 0)).toBeNull();
  });

  it('estime correctement un tap Android sur un surlignage', () => {
    const model = buildArticleText(DEMO_DOC);
    const paragraphs = buildParagraphLayouts(model);
    const firstSeg = DEMO_DOC.segments[0]!;
    const ranges = buildHighlightRanges(model, [
      {
        id: 'hl-first',
        text: firstSeg.text.slice(0, 12),
        canonicalStart: firstSeg.start,
        canonicalEnd: firstSeg.start + 12,
        contentSha: DEMO_DOC.sha,
      },
    ]);

    const hit = estimateHighlightAtPoint({
      text: model.text,
      paragraphs,
      ranges,
      x: 24,
      y: 12,
      contentWidth: 360,
      fontSize: 17.5,
      lineHeight: 28.5,
    });
    expect(hit?.hl.id).toBe('hl-first');
  });

  it('calcule un point de repli borné sans métriques de lignes', () => {
    const point = resolveTextPoint([], 10, 18, 360, 28.5);
    expect(point.x).toBe(180);
    expect(point.y).toBeGreaterThan(0);
  });

  it('résout la famille éditoriale Newsreader par plateforme', () => {
    expect(resolveEditorialFontFamily({}, 'ios')).toBe('Newsreader_400Regular');
    expect(resolveEditorialFontFamily({ bold: true }, 'android')).toBe('Newsreader_700Bold');
    expect(resolveEditorialFontFamily({ italic: true }, 'ios')).toBe(
      'Newsreader_400Regular_Italic'
    );
    expect(resolveEditorialFontFamily({ mono: true }, 'ios')).toBe('Menlo');
    expect(resolveEditorialFontFamily({ mono: true }, 'android')).toBe('monospace');
    expect(resolveEditorialFontFamily({}, 'web')).toContain('Newsreader');
  });
});
