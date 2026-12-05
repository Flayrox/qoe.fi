import { t } from '@lingui/core/macro';
import { getArticleUrl } from '@qoe/config/routes';
import type { LibraryBookmark, LibraryHighlight } from './LibraryClient';
import { formatDate } from '@qoe/formatters';

export type LibraryTab = 'bookmarks' | 'highlights' | 'annotations';
export type ReadingTimeFilter = 'all' | 'quick' | 'medium' | 'deep';

/**
 * Résout l'onglet actif à partir des query params d'URL (?tab=...).
 */
export function resolveLibraryTab(tab?: string | null): LibraryTab {
  if (tab === 'highlights') return 'highlights';
  if (tab === 'annotations') return 'annotations';
  return 'bookmarks';
}

/**
 * Nettoie le HTML brut d'un article pour en extraire un aperçu textuel élégant.
 */
export function cleanArticleExcerpt(rawContent: string, maxLength = 160): string {
  if (!rawContent) return '';
  const stripped = rawContent
    .replace(/<[^>]*>?/gm, ' ')
    .replace(/\s+([.,;:!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (stripped.length <= maxLength) return stripped;
  return stripped.slice(0, maxLength).trim() + '…';
}

/**
 * Filtre les signets en temps réel selon une requête de recherche.
 */
export function filterBookmarks(bookmarks: LibraryBookmark[], query: string): LibraryBookmark[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return bookmarks;
  return bookmarks.filter((b) => {
    const titleMatch = b.article.title.toLowerCase().includes(normalized);
    const authorMatch = (b.article.author.name || '').toLowerCase().includes(normalized);
    const categoryMatch = (b.article.category?.name || '').toLowerCase().includes(normalized);
    return titleMatch || authorMatch || categoryMatch;
  });
}

/**
 * Filtre les signets selon la durée estimée de lecture (< 5 min, 5-15 min, > 15 min).
 */
export function filterBookmarksByTime(
  bookmarks: LibraryBookmark[],
  filter: ReadingTimeFilter
): LibraryBookmark[] {
  if (!Array.isArray(bookmarks)) return [];
  if (filter === 'quick') {
    return bookmarks.filter((b) => (b.article.readingTime || 0) < 5);
  }
  if (filter === 'medium') {
    return bookmarks.filter(
      (b) => (b.article.readingTime || 0) >= 5 && (b.article.readingTime || 0) <= 15
    );
  }
  if (filter === 'deep') {
    return bookmarks.filter((b) => (b.article.readingTime || 0) > 15);
  }
  return bookmarks;
}

/**
 * Calcule le cumul des minutes de lecture pour une liste d'articles sauvegardés.
 */
export function calculateTotalReadingMinutes(bookmarks: LibraryBookmark[]): number {
  if (!Array.isArray(bookmarks)) return 0;
  return bookmarks.reduce((acc, b) => acc + (b.article.readingTime || 0), 0);
}

/**
 * Formate une citation pour le presse-papier avec les métadonnées de source.
 */
export function formatQuoteForClipboard(h: LibraryHighlight): string {
  const pubName = h.article.publisher.name || 'Qoefi';
  // Une citation collée ailleurs doit porter une URL absolue : `absolute`
  // remplace le préfixe `https://qoe.fi` codé en dur (et suit l'environnement).
  const url = getArticleUrl(h.article, { preferTenant: true, absolute: true });
  return t`« ${h.text} »\n— ${pubName}, dans "${h.article.title}"\n${url}`;
}

/**
 * Filtre les surlignages en temps réel selon une requête de recherche.
 */
export function filterHighlights(
  highlights: LibraryHighlight[],
  query: string
): LibraryHighlight[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return highlights;
  return highlights.filter((h) => {
    const textMatch = h.text.toLowerCase().includes(normalized);
    const noteMatch = (h.note || '').toLowerCase().includes(normalized);
    const titleMatch = h.article.title.toLowerCase().includes(normalized);
    const pubMatch = (h.article.publisher.name || '').toLowerCase().includes(normalized);
    return textMatch || noteMatch || titleMatch || pubMatch;
  });
}

/**
 * Filtre spécifiquement les annotations (surlignages avec note rédigée).
 */
export function filterAnnotations(
  highlights: LibraryHighlight[],
  query: string
): LibraryHighlight[] {
  const annotated = highlights.filter((h) => Boolean(h.note && h.note.trim().length > 0));
  return filterHighlights(annotated, query);
}

/**
 * Génère le fichier Markdown pour export (Notion, Obsidian, Bear).
 */
export function generateHighlightsMarkdown(
  highlights: LibraryHighlight[],
  exportDate: Date = new Date()
): string {
  if (!Array.isArray(highlights) || highlights.length === 0) return '';

  const dateStr = formatDate(exportDate, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  let md = t`# 📚 Bibliothèque de Surlignages — Qoefi\n\n`;
  md += t`*Export généré le ${dateStr}*\n\n---\n\n`;

  const grouped = new Map<
    string,
    { title: string; publisher: string; items: LibraryHighlight[] }
  >();

  highlights.forEach((h) => {
    if (!grouped.has(h.article.id)) {
      grouped.set(h.article.id, {
        title: h.article.title,
        publisher: h.article.publisher.name,
        items: [],
      });
    }
    grouped.get(h.article.id)!.items.push(h);
  });

  grouped.forEach((group) => {
    md += t`## 📖 ${group.title}\n`;
    md += t`*Source : ${group.publisher}*\n\n`;
    group.items.forEach((item) => {
      md += t`> « ${item.text} »\n`;
      if (item.note) {
        md += t`>\n> ✍️ **Annotation :** *${item.note}*\n`;
      }
      md += `\n`;
    });
    md += `---\n\n`;
  });

  return md;
}
