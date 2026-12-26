// =====================================================================
// 📬 Aides « newsletter rattachée à un article »
// =====================================================================
// Le serveur Go construit aussi ce corps par défaut quand le HTML est vide.
// Ici, on le préremplit dans le compositeur pour que le créateur voie le
// titre, l'extrait et le lien avant d'enregistrer.
// =====================================================================

export interface NewsletterArticleOption {
  id: string;
  title: string;
  excerpt: string;
  url: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Corps par défaut d'une newsletter qui annonce un article. */
export function buildArticleNewsletterHtml(article: {
  title: string;
  excerpt?: string;
  url: string;
}): string {
  const link = escapeHtml(article.url);
  const title = escapeHtml(article.title);
  const excerpt = (article.excerpt ?? '').trim();
  const parts = [
    `<h2><a href="${link}">${title}</a></h2>`,
    excerpt ? `<p>${escapeHtml(excerpt)}</p>` : '',
    `<p><a href="${link}">Lire l'article</a></p>`,
  ];
  return parts.filter(Boolean).join('\n');
}

/** Normalise la liste d'articles renvoyée par Go. */
export function normalizeNewsletterArticles(raw: unknown): NewsletterArticleOption[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as Record<string, unknown>;
    const id = typeof row.id === 'string' ? row.id : '';
    const title = typeof row.title === 'string' ? row.title : '';
    const url = typeof row.url === 'string' ? row.url : '';
    if (!id || !title) return [];
    return [
      {
        id,
        title,
        url,
        excerpt: typeof row.excerpt === 'string' ? row.excerpt : '',
      },
    ];
  });
}
