// =====================================================================
// safe-url.ts — frontière des URLs contrôlées par le créateur (Stage)
// =====================================================================
// Les liens de navigation et les URLs d'images viennent de la base. Un
// `javascript:`, un `data:` ou une URL avec identifiants ne doit jamais
// atteindre un <a href> ou un <img src>, même si React/Next filtrent déjà.
// =====================================================================

function hasUnsafeCharacters(value: string): boolean {
  // Contrôles, retours ligne et antislashs : parsing ambigu entre navigateurs.
  return /[\u0000-\u001f\u007f\\]/.test(value) || value.length > 2048;
}

function parseHttpUrl(raw: unknown): URL | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value || hasUnsafeCharacters(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (!url.hostname || url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

function isLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return (
    host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.localhost')
  );
}

/** Lien externe sûr : HTTP(S) uniquement, sans identifiants. */
export function safeHttpUrl(raw: unknown): string | null {
  const url = parseHttpUrl(raw);
  return url ? url.toString() : null;
}

/** Image distante : HTTPS, ou HTTP uniquement vers le poste de développement. */
export function safeImageUrl(raw: unknown): string | null {
  const url = parseHttpUrl(raw);
  if (!url) return null;
  // En production, aucune image HTTP (mixed content, pistage localhost) ; le
  // HTTP local reste toléré pour le développement du Stage.
  if (
    url.protocol === 'http:' &&
    (process.env.NODE_ENV === 'production' || !isLocalHost(url.hostname))
  ) {
    return null;
  }
  return url.toString();
}

/**
 * Domaine public d'une publication → URL HTTPS sûre. Refuse les caractères
 * d'autorité (`@`, `:`, `/`, `?`, `#`) et les domaines qui ne seraient pas
 * exactement l'hôte parsé (protection contre `evil.com@qoe.fi`).
 */
export function safeDomainUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const domain = raw.trim().toLowerCase();
  if (!domain || domain.length > 253) return null;
  if (!/^[a-z0-9.-]+$/.test(domain)) return null;
  if (domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) return null;
  if (!domain.includes('.')) return null;

  const url = parseHttpUrl(`https://${domain}`);
  if (!url || url.protocol !== 'https:') return null;
  if (url.hostname !== domain || url.pathname !== '/' || url.search || url.hash) return null;
  return `https://${domain}`;
}
