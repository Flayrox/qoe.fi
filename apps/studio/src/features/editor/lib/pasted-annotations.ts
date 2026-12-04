import type { MarkType, Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';

export type PastedAnnotationSyntax = 'highlight' | 'wiki' | 'braces';

export interface DetectedPastedAnnotation {
  /** Identifiant stable pour la sélection dans la modale groupée. */
  id: string;
  /** Position de début du motif complet dans le document ProseMirror. */
  from: number;
  /** Position de fin du motif complet dans le document ProseMirror. */
  to: number;
  /** Position de début du texte cible (sans le délimiteur ouvrant). */
  targetFrom: number;
  /** Position de fin du texte cible (sans le délimiteur fermant ni la note). */
  targetTo: number;
  /** Texte cible qui recevra la marque d'annotation. */
  targetText: string;
  /** Contenu de la note détectée. */
  noteText: string;
  /** Syntaxe détectée. */
  syntax: PastedAnnotationSyntax;
  /** Extrait de phrase avant le motif pour situer le passage. */
  contextBefore: string;
  /** Extrait de phrase après le motif pour situer le passage. */
  contextAfter: string;
}

/**
 * Syntaxes reconnues au collage :
 * 1. `==Texte==[Note]` (recommandée, sans ambiguïté)
 * 2. `[[Texte|Note]]` (wiki-style, sans ambiguïté)
 * 3. `{Texte}(Note)` (historique, stricte : aucun espace entre `}` et `(`, note ≥ 2 caractères)
 */
const PASTED_ANNOTATION_SOURCE =
  /==([^=\n]+?)==\[([^\[\]\n]+?)\]|\[\[([^\[\]|\n]+?)\|([^\[\]\n]+?)\]\]|\{([^{}\n<>]+?)\}\(([^()\n<>]{2,}?)\)/
    .source;

const PASTED_ANNOTATION_TEST_REGEX = new RegExp(PASTED_ANNOTATION_SOURCE);

const EXCLUDED_MARKS = new Set(['code', 'link', 'annotationMark']);

export function hasPastedAnnotationSyntax(text: string): boolean {
  if (!text) return false;
  return PASTED_ANNOTATION_TEST_REGEX.test(text);
}

function rangeHasExcludedMark(doc: ProseMirrorNode, from: number, to: number): boolean {
  let excluded = false;
  doc.nodesBetween(from, to, (node) => {
    if (excluded) return false;
    if (!node.isText) return true;
    if (node.marks.some((mark) => EXCLUDED_MARKS.has(mark.type.name))) {
      excluded = true;
      return false;
    }
    return false;
  });
  return excluded;
}

/**
 * Parcourt les blocs de texte du document ProseMirror dans `[minPos, maxPos]`
 * pour détecter les motifs d'annotation collés, en ignorant les blocs de code,
 * le code inline, les liens et les passages déjà annotés.
 */
export function findPastedAnnotations(
  doc: ProseMirrorNode,
  minPos = 0,
  maxPos = doc.content.size
): DetectedPastedAnnotation[] {
  const results: DetectedPastedAnnotation[] = [];
  const globalRegex = new RegExp(PASTED_ANNOTATION_SOURCE, 'g');

  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    if (node.type.name === 'codeBlock') return false;

    const blockStart = pos + 1;
    const blockEnd = pos + node.nodeSize - 1;
    if (blockEnd < minPos || blockStart > maxPos) return false;

    // Chaque caractère de blockText correspond exactement à `blockStart + index`
    // dans le document ProseMirror (les feuilles inline comme <br> valent '\n').
    let blockText = '';
    node.forEach((child) => {
      if (child.isText && child.text) {
        blockText += child.text;
      } else {
        blockText += '\n'.repeat(child.nodeSize);
      }
    });

    globalRegex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = globalRegex.exec(blockText)) !== null) {
      const matchStart = match.index;
      const matchEnd = matchStart + match[0].length;
      const from = blockStart + matchStart;
      const to = blockStart + matchEnd;
      if (from < minPos || to > maxPos) continue;

      let syntax: PastedAnnotationSyntax;
      let targetText: string;
      let noteText: string;
      let prefixLen: number;

      if (match[1] !== undefined && match[2] !== undefined) {
        syntax = 'highlight';
        targetText = match[1];
        noteText = match[2].trim();
        prefixLen = 2; // `==`
      } else if (match[3] !== undefined && match[4] !== undefined) {
        syntax = 'wiki';
        targetText = match[3];
        noteText = match[4].trim();
        prefixLen = 2; // `[[`
      } else {
        syntax = 'braces';
        targetText = match[5] ?? '';
        noteText = (match[6] ?? '').trim();
        prefixLen = 1; // `{`
      }

      if (!targetText.trim() || !noteText) continue;
      if (rangeHasExcludedMark(doc, from, to)) continue;

      const targetFrom = from + prefixLen;
      const targetTo = targetFrom + targetText.length;

      const beforeStart = Math.max(0, matchStart - 45);
      const afterEnd = Math.min(blockText.length, matchEnd + 45);
      const contextBefore =
        (beforeStart > 0 ? '…' : '') +
        blockText.slice(beforeStart, matchStart).replace(/\n+/g, ' ');
      const contextAfter =
        blockText.slice(matchEnd, afterEnd).replace(/\n+/g, ' ') +
        (afterEnd < blockText.length ? '…' : '');

      results.push({
        id: `${from}-${to}`,
        from,
        to,
        targetFrom,
        targetTo,
        targetText,
        noteText,
        syntax,
        contextBefore,
        contextAfter,
      });
    }

    return false;
  });

  return results;
}

/**
 * Convertit une occurrence détectée à `[match.from, match.to]` en `targetText`
 * porteur de `annotationMark`, tout en préservant les marques inline existantes
 * (gras, italique, souligné) à l'intérieur du passage cible.
 */
export function convertPastedAnnotationInTr(
  tr: Transaction,
  markType: MarkType,
  match: DetectedPastedAnnotation,
  noteOverride?: string
): void {
  const note = (noteOverride ?? match.noteText).trim() || match.noteText;
  const targetLength = match.targetTo - match.targetFrom;
  tr.delete(match.targetTo, match.to);
  tr.delete(match.from, match.targetFrom);
  tr.addMark(match.from, match.from + targetLength, markType.create({ note }));
}
