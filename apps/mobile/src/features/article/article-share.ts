// =====================================================================
// 🔗 article-share.ts — URL publique et message de partage d'un article
// =====================================================================
// Construit un lien public sûr à partir de la réponse article (canonicalUrl,
// domaine personnalisé, sous-domaine, sinon page lecteur /p/{slug}). Aucune
// entrée utilisateur brute n'est concaténée sans validation : un canonicalUrl
// `javascript:` ou un domaine mal formé retombe sur l'URL de repli.
// =====================================================================

export interface ArticleSharePublisher {
  slug?: string | null;
  subdomain?: string | null;
  customDomain?: string | null;
}

export interface ArticleShareSource {
  slug: string;
  title?: string | null;
  canonicalUrl?: string | null;
  publisher?: ArticleSharePublisher | null;
  originPublisher?: ArticleSharePublisher | null;
}

const HOST_PATTERN = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i;
const SUBDOMAIN_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

function normalizeCustomDomain(raw: string | null | undefined): string | null {
  const clean = (raw ?? '').trim().toLowerCase().replace(/\.$/, '');
  return HOST_PATTERN.test(clean) ? clean : null;
}

function normalizeSubdomain(raw: string | null | undefined): string | null {
  const clean = (raw ?? '').trim().toLowerCase();
  return SUBDOMAIN_PATTERN.test(clean) ? clean : null;
}

function safeCanonicalUrl(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? '').trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/** URL publique d'un article : jamais de schéma non HTTP(S). */
export function buildArticleShareUrl(article: ArticleShareSource): string {
  const canonical = safeCanonicalUrl(article.canonicalUrl);
  if (canonical) return canonical;

  const slug = encodeURIComponent(article.slug || '');
  const publisherDomain = normalizeCustomDomain(article.publisher?.customDomain);
  const originDomain = normalizeCustomDomain(article.originPublisher?.customDomain);
  const customDomain = publisherDomain ?? originDomain;
  if (customDomain) return `https://${customDomain}/${slug}`;

  const publisherSubdomain = normalizeSubdomain(article.publisher?.subdomain);
  const originSubdomain = normalizeSubdomain(article.originPublisher?.subdomain);
  const subdomain = publisherSubdomain ?? originSubdomain;
  if (subdomain) return `https://${subdomain}.qoe.fi/${slug}`;

  return `https://qoe.fi/p/${slug}`;
}

/** Texte partagé (titre + lien) pour les cibles qui n'acceptent qu'un message. */
export function buildArticleShareMessage(title: string, url: string): string {
  const cleanTitle = title.trim();
  return cleanTitle ? `${cleanTitle}\n${url}` : url;
}
