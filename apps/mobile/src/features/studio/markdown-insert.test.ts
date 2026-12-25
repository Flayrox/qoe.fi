import { describe, expect, it } from 'vitest';

import {
  insertMarkdown,
  parseMarkdownInlineSpans,
  parseMarkdownPreviewBlocks,
} from './markdown-insert';

describe('insertMarkdown — helpers purs de la barre d’outils éditeur', () => {
  it('enveloppe la sélection en gras puis la retire au second clic', () => {
    const first = insertMarkdown('Bonjour monde', { start: 8, end: 13 }, 'bold');
    expect(first.text).toBe('Bonjour **monde**');
    expect(first.selection).toEqual({ start: 10, end: 15 });

    const second = insertMarkdown(first.text, first.selection, 'bold');
    expect(second.text).toBe('Bonjour monde');
    expect(second.selection).toEqual({ start: 8, end: 13 });
  });

  it('insère un texte d’exemple sélectionné sans sélection active (italique)', () => {
    const res = insertMarkdown('Texte ', { start: 6, end: 6 }, 'italic');
    expect(res.text).toBe('Texte *italique*');
    expect(res.text.slice(res.selection.start, res.selection.end)).toBe('italique');
  });

  it('préfixe et retire H2, citation et liste sur une ou plusieurs lignes', () => {
    const h2 = insertMarkdown('Un titre', { start: 2, end: 2 }, 'h2');
    expect(h2.text).toBe('## Un titre');
    expect(insertMarkdown(h2.text, h2.selection, 'h2').text).toBe('Un titre');

    const quote = insertMarkdown('Première\nDeuxième', { start: 0, end: 17 }, 'quote');
    expect(quote.text).toBe('> Première\n> Deuxième');
    expect(insertMarkdown(quote.text, quote.selection, 'quote').text).toBe('Première\nDeuxième');

    const list = insertMarkdown('', { start: 0, end: 0 }, 'list');
    expect(list.text).toBe('- Élément');
    expect(list.text.slice(list.selection.start, list.selection.end)).toBe('Élément');
  });

  it('insère un lien autour de la sélection ou avec un libellé par défaut', () => {
    const withSel = insertMarkdown('Lire la doc', { start: 8, end: 11 }, 'link');
    expect(withSel.text).toBe('Lire la [doc](https://)');
    expect(withSel.text.slice(withSel.selection.start, withSel.selection.end)).toBe('https://');

    const empty = insertMarkdown('', { start: 0, end: 0 }, 'link');
    expect(empty.text).toBe('[texte du lien](https://)');
    expect(empty.text.slice(empty.selection.start, empty.selection.end)).toBe('texte du lien');
  });

  it('insère une image avec URL fournie sur sa propre ligne', () => {
    const res = insertMarkdown('Intro', { start: 5, end: 5 }, 'image', {
      url: 'https://cdn.example/cover.jpg',
      alt: 'Couverture',
    });
    expect(res.text).toBe('Intro\n![Couverture](https://cdn.example/cover.jpg)');
    expect(res.selection.start).toBe(res.text.length);
  });

  it('borne et normalise les sélections inversées ou hors limites', () => {
    const res = insertMarkdown('abc', { start: 99, end: 1 }, 'bold');
    expect(res.text).toBe('a**bc**');
    expect(res.selection).toEqual({ start: 3, end: 5 });
  });
});

describe('parseMarkdownPreviewBlocks & parseMarkdownInlineSpans', () => {
  it('découpe correctement titres, paragraphes, citations, listes et images', () => {
    const md = [
      '## Mon sous-titre',
      '',
      'Un paragraphe avec du **gras**.',
      '',
      '> Une citation',
      '> sur deux lignes',
      '',
      '- Point A',
      '- Point B',
      '',
      '![Illustration](https://example.org/img.png)',
    ].join('\n');

    expect(parseMarkdownPreviewBlocks(md)).toEqual([
      { type: 'heading', level: 2, text: 'Mon sous-titre' },
      { type: 'paragraph', text: 'Un paragraphe avec du **gras**.' },
      { type: 'quote', text: 'Une citation sur deux lignes' },
      { type: 'list', items: ['Point A', 'Point B'] },
      { type: 'image', alt: 'Illustration', url: 'https://example.org/img.png' },
    ]);
  });

  it('parse les segments inline gras, italique, code et lien', () => {
    expect(
      parseMarkdownInlineSpans('Texte **fort**, *doux*, `code` et [Qoe](https://qoe.fi).')
    ).toEqual([
      { text: 'Texte ' },
      { text: 'fort', bold: true },
      { text: ', ' },
      { text: 'doux', italic: true },
      { text: ', ' },
      { text: 'code', code: true },
      { text: ' et ' },
      { text: 'Qoe', link: 'https://qoe.fi' },
      { text: '.' },
    ]);
  });
});
