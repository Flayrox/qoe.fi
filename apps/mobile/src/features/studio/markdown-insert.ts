// =====================================================================
// 📝 markdown-insert.ts — Helpers purs Markdown (insertion + aperçu)
// =====================================================================
// Logique pure testable sans React Native pour la barre d'outils clavier
// et le mode Aperçu instantané de l'éditeur d'articles mobile.
// =====================================================================

export type MarkdownFormatKind = 'h2' | 'bold' | 'italic' | 'quote' | 'list' | 'link' | 'image';

export interface TextSelection {
  start: number;
  end: number;
}

export interface MarkdownInsertResult {
  text: string;
  selection: TextSelection;
}

function clampSelection(text: string, selection: TextSelection): TextSelection {
  const max = text.length;
  const rawStart = Number.isFinite(selection.start) ? selection.start : max;
  const rawEnd = Number.isFinite(selection.end) ? selection.end : max;
  const a = Math.max(0, Math.min(max, Math.floor(rawStart)));
  const b = Math.max(0, Math.min(max, Math.floor(rawEnd)));
  return a <= b ? { start: a, end: b } : { start: b, end: a };
}

function wrapInline(
  text: string,
  sel: TextSelection,
  marker: string,
  placeholder: string
): MarkdownInsertResult {
  const before = text.slice(0, sel.start);
  const selected = text.slice(sel.start, sel.end);
  const after = text.slice(sel.end);
  const mLen = marker.length;

  // Toggle off si la sélection est déjà entourée du marqueur.
  if (
    before.endsWith(marker) &&
    after.startsWith(marker) &&
    (marker !== '*' || !(before.endsWith('**') && after.startsWith('**')))
  ) {
    const nextText = before.slice(0, -mLen) + selected + after.slice(mLen);
    return {
      text: nextText,
      selection: { start: sel.start - mLen, end: sel.end - mLen },
    };
  }

  // Toggle off si le marqueur est inclus dans la sélection.
  if (
    selected.length >= mLen * 2 &&
    selected.startsWith(marker) &&
    selected.endsWith(marker) &&
    (marker !== '*' || !(selected.startsWith('**') && selected.endsWith('**')))
  ) {
    const inner = selected.slice(mLen, -mLen);
    const nextText = before + inner + after;
    return {
      text: nextText,
      selection: { start: sel.start, end: sel.start + inner.length },
    };
  }

  if (selected.length > 0) {
    const nextText = `${before}${marker}${selected}${marker}${after}`;
    return {
      text: nextText,
      selection: { start: sel.start + mLen, end: sel.end + mLen },
    };
  }

  const nextText = `${before}${marker}${placeholder}${marker}${after}`;
  return {
    text: nextText,
    selection: {
      start: sel.start + mLen,
      end: sel.start + mLen + placeholder.length,
    },
  };
}

function prefixSelectedLines(
  text: string,
  sel: TextSelection,
  prefix: string,
  placeholder: string
): MarkdownInsertResult {
  const lineStart = text.lastIndexOf('\n', sel.start - 1) + 1;
  const rawLineEnd = text.indexOf('\n', sel.end);
  const lineEnd = rawLineEnd === -1 ? text.length : rawLineEnd;

  const before = text.slice(0, lineStart);
  const block = text.slice(lineStart, lineEnd);
  const after = text.slice(lineEnd);

  if (block.length === 0) {
    const inserted = `${prefix}${placeholder}`;
    return {
      text: `${before}${inserted}${after}`,
      selection: {
        start: lineStart + prefix.length,
        end: lineStart + inserted.length,
      },
    };
  }

  const lines = block.split('\n');
  const allPrefixed = lines.every((line) => line.startsWith(prefix));
  const nextLines = allPrefixed
    ? lines.map((line) => line.slice(prefix.length))
    : lines.map((line) => (line.startsWith(prefix) ? line : `${prefix}${line}`));
  const nextBlock = nextLines.join('\n');

  return {
    text: `${before}${nextBlock}${after}`,
    selection: {
      start: lineStart,
      end: lineStart + nextBlock.length,
    },
  };
}

/**
 * Insère une syntaxe Markdown autour de la sélection courante (ou place
 * un texte d'exemple sélectionné si le curseur est ponctuel).
 */
export function insertMarkdown(
  source: string,
  selection: TextSelection,
  kind: MarkdownFormatKind,
  options?: { url?: string; alt?: string }
): MarkdownInsertResult {
  const sel = clampSelection(source, selection);
  const before = source.slice(0, sel.start);
  const selected = source.slice(sel.start, sel.end);
  const after = source.slice(sel.end);

  switch (kind) {
    case 'h2':
      return prefixSelectedLines(source, sel, '## ', 'Sous-titre');
    case 'bold':
      return wrapInline(source, sel, '**', 'gras');
    case 'italic':
      return wrapInline(source, sel, '*', 'italique');
    case 'quote':
      return prefixSelectedLines(source, sel, '> ', 'Citation');
    case 'list':
      return prefixSelectedLines(source, sel, '- ', 'Élément');
    case 'link': {
      const targetUrl = options?.url ?? 'https://';
      if (selected.length > 0) {
        const inserted = `[${selected}](${targetUrl})`;
        const urlStart = sel.start + selected.length + 3;
        return {
          text: `${before}${inserted}${after}`,
          selection: { start: urlStart, end: urlStart + targetUrl.length },
        };
      }
      const label = 'texte du lien';
      const inserted = `[${label}](${targetUrl})`;
      return {
        text: `${before}${inserted}${after}`,
        selection: { start: sel.start + 1, end: sel.start + 1 + label.length },
      };
    }
    case 'image': {
      const alt = options?.alt ?? (selected.trim() || 'légende');
      const url = options?.url ?? 'https://';
      const needsLeadingBreak = before.length > 0 && !before.endsWith('\n');
      const needsTrailingBreak = after.length > 0 && !after.startsWith('\n');
      const lead = needsLeadingBreak ? '\n' : '';
      const trail = needsTrailingBreak ? '\n' : '';
      const inserted = `${lead}![${alt}](${url})${trail}`;
      if (options?.url) {
        const caret = sel.start + inserted.length;
        return {
          text: `${before}${inserted}${after}`,
          selection: { start: caret, end: caret },
        };
      }
      const altStart = sel.start + lead.length + 2;
      return {
        text: `${before}${inserted}${after}`,
        selection: { start: altStart, end: altStart + alt.length },
      };
    }
  }
}

export type MarkdownPreviewBlock =
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'quote'; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'image'; alt: string; url: string }
  | { type: 'paragraph'; text: string };

/** Découpe un Markdown simple en blocs pour l'aperçu mobile natif. */
export function parseMarkdownPreviewBlocks(markdown: string): MarkdownPreviewBlock[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownPreviewBlock[] = [];
  let paragraphLines: string[] = [];
  let listItems: string[] = [];
  let quoteLines: string[] = [];

  const flushParagraph = () => {
    if (paragraphLines.length === 0) return;
    blocks.push({ type: 'paragraph', text: paragraphLines.join(' ').trim() });
    paragraphLines = [];
  };
  const flushList = () => {
    if (listItems.length === 0) return;
    blocks.push({ type: 'list', items: listItems });
    listItems = [];
  };
  const flushQuote = () => {
    if (quoteLines.length === 0) return;
    blocks.push({ type: 'quote', text: quoteLines.join(' ').trim() });
    quoteLines = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      flushList();
      flushQuote();
      continue;
    }

    const imageMatch = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(line);
    if (imageMatch) {
      flushParagraph();
      flushList();
      flushQuote();
      blocks.push({ type: 'image', alt: imageMatch[1], url: imageMatch[2] });
      continue;
    }

    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(line);
    if (headingMatch) {
      flushParagraph();
      flushList();
      flushQuote();
      const level = Math.min(3, Math.max(1, headingMatch[1].length)) as 1 | 2 | 3;
      blocks.push({ type: 'heading', level, text: headingMatch[2].trim() });
      continue;
    }

    if (line.startsWith('> ')) {
      flushParagraph();
      flushList();
      quoteLines.push(line.slice(2).trim());
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      flushParagraph();
      flushQuote();
      listItems.push(line.replace(/^[-*]\s+/, '').trim());
      continue;
    }

    flushList();
    flushQuote();
    paragraphLines.push(line);
  }

  flushParagraph();
  flushList();
  flushQuote();
  return blocks;
}

export interface MarkdownInlineSpan {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  link?: string;
}

const INLINE_TOKEN_RE = /(\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)|\*([^*]+)\*)/g;

/** Découpe une ligne en segments inline (gras, italique, code, lien). */
export function parseMarkdownInlineSpans(input: string): MarkdownInlineSpan[] {
  const spans: MarkdownInlineSpan[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;
  INLINE_TOKEN_RE.lastIndex = 0;

  while ((match = INLINE_TOKEN_RE.exec(input)) !== null) {
    if (match.index > cursor) {
      spans.push({ text: input.slice(cursor, match.index) });
    }
    if (match[2] !== undefined) {
      spans.push({ text: match[2], bold: true });
    } else if (match[3] !== undefined) {
      spans.push({ text: match[3], code: true });
    } else if (match[4] !== undefined && match[5] !== undefined) {
      spans.push({ text: match[4], link: match[5] });
    } else if (match[6] !== undefined) {
      spans.push({ text: match[6], italic: true });
    }
    cursor = match.index + match[0].length;
  }

  if (cursor < input.length) {
    spans.push({ text: input.slice(cursor) });
  }
  return spans.length > 0 ? spans : [{ text: input }];
}
