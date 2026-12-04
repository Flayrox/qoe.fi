/**
 * Estimation unifiée du temps de lecture d'un article (éditeur, aperçu et API).
 *
 * Prend en compte :
 * - le texte principal (~220 mots/min, arrondi à la minute la plus proche),
 * - les annotations officielles (`mark[data-annotation-note]` : mots des notes
 *   à ~200 mots/min + 4 s d'ouverture/retour au texte par annotation),
 * - les images (temps d'observation dégressif de 10 s à 3 s).
 */

export const BODY_WORDS_PER_MINUTE = 220;
export const ANNOTATION_WORDS_PER_MINUTE = 200;
export const ANNOTATION_OVERHEAD_SECONDS = 4;

export interface ReadingTimeParts {
  bodyWords: number;
  annotationCount: number;
  annotationWords: number;
  imageCount: number;
}

export interface ReadingTimeEstimate extends ReadingTimeParts {
  minutes: number;
  totalSeconds: number;
  bodySeconds: number;
  annotationSeconds: number;
  imageSeconds: number;
}

const BLOCK_TAG_REGEX =
  /<\/?(?:p|div|br|li|ul|ol|blockquote|pre|h[1-6]|tr|td|th|hr|figure|figcaption)\b[^>]*>/gi;
const ANY_TAG_REGEX = /<[^>]*>/g;
const ANNOTATION_NOTE_ATTR_REGEX =
  /<mark\b[^>]*\bdata-annotation-note=(?:"([^"]*)"|'([^']*)')[^>]*>/gi;
const IMG_TAG_REGEX = /<img\b[^>]*>/gi;

function decodeBasicHtmlEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

/**
 * Compte les mots d'un texte brut en ignorant la ponctuation isolée.
 */
export function countWordsInText(text: string): number {
  if (!text) return 0;
  const tokens = text.trim().split(/\s+/);
  let count = 0;
  for (const token of tokens) {
    if (token && /[\p{L}\p{N}]/u.test(token)) {
      count += 1;
    }
  }
  return count;
}

/**
 * Calcule le temps d'observation cumulé pour `imageCount` images (10s, 9s, …, min 3s).
 */
export function computeImageSeconds(imageCount: number): number {
  let seconds = 0;
  for (let i = 0; i < imageCount; i += 1) {
    seconds += Math.max(3, 10 - i);
  }
  return seconds;
}

/**
 * Estime le temps de lecture à partir des métriques déjà extraites.
 */
export function estimateReadingTimeFromParts(parts: ReadingTimeParts): ReadingTimeEstimate {
  const bodyWords = Math.max(0, parts.bodyWords);
  const annotationCount = Math.max(0, parts.annotationCount);
  const annotationWords = Math.max(0, parts.annotationWords);
  const imageCount = Math.max(0, parts.imageCount);

  const bodySeconds = (bodyWords / BODY_WORDS_PER_MINUTE) * 60;
  const annotationSeconds =
    annotationCount * ANNOTATION_OVERHEAD_SECONDS +
    (annotationWords / ANNOTATION_WORDS_PER_MINUTE) * 60;
  const imageSeconds = computeImageSeconds(imageCount);

  const totalSeconds = Math.round(bodySeconds + annotationSeconds + imageSeconds);
  const hasContent = bodyWords > 0 || annotationWords > 0 || imageCount > 0;
  const minutes = hasContent ? Math.max(1, Math.round(totalSeconds / 60)) : 0;

  return {
    minutes,
    totalSeconds,
    bodyWords,
    bodySeconds: Math.round(bodySeconds),
    annotationCount,
    annotationWords,
    annotationSeconds: Math.round(annotationSeconds),
    imageCount,
    imageSeconds,
  };
}

/**
 * Estime le temps de lecture d'un article à partir de son HTML publié/éditeur.
 */
export function estimateReadingTimeFromHtml(html: string): ReadingTimeEstimate {
  if (!html) {
    return estimateReadingTimeFromParts({
      bodyWords: 0,
      annotationCount: 0,
      annotationWords: 0,
      imageCount: 0,
    });
  }

  let annotationCount = 0;
  let annotationWords = 0;
  ANNOTATION_NOTE_ATTR_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = ANNOTATION_NOTE_ATTR_REGEX.exec(html)) !== null) {
    const rawNote = match[1] ?? match[2] ?? '';
    const note = decodeBasicHtmlEntities(rawNote).trim();
    if (!note) continue;
    annotationCount += 1;
    annotationWords += countWordsInText(note);
  }

  const imageMatches = html.match(IMG_TAG_REGEX);
  const imageCount = imageMatches ? imageMatches.length : 0;

  const plainBody = decodeBasicHtmlEntities(
    html.replace(BLOCK_TAG_REGEX, ' ').replace(ANY_TAG_REGEX, '')
  );
  const bodyWords = countWordsInText(plainBody);

  return estimateReadingTimeFromParts({
    bodyWords,
    annotationCount,
    annotationWords,
    imageCount,
  });
}
