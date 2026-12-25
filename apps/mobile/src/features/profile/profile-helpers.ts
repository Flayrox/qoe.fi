// =====================================================================
// 🧩 profile-helpers.ts — Logique pure du profil mobile
// =====================================================================
// Fonctions déterministes (formatage compact, devises localisées,
// construction des onglets sticky, résolution du sous-titre de header et
// d'identité) testées unitairement dans `profile-helpers.test.ts`.
// =====================================================================

import { formatCompactCount, formatCurrency } from '@qoe/formatters';
import type { PublicProfileData } from '@qoe/sdk/mobile';

export type ProfileTabKey = 'thoughts' | 'replies' | 'articles' | 'saved' | 'about';

export interface ProfileTabDefinition {
  key: ProfileTabKey;
  /** Vrai si l'onglet est privé (icône cadenas discret). */
  locked?: boolean;
}

/**
 * Construit la liste des onglets affichés sous la bio du profil :
 * - Toujours : Pensées | Réponses | Articles
 * - Si `isOwn` : + Enregistrés (cadenas discret, signets du compte)
 * - Si `isMedia` : + À propos (présentation, liens, site web)
 */
export function buildProfileTabs(options: {
  isOwn: boolean;
  isMedia: boolean;
}): ProfileTabDefinition[] {
  const tabs: ProfileTabDefinition[] = [
    { key: 'thoughts' },
    { key: 'replies' },
    { key: 'articles' },
  ];
  if (options.isOwn) {
    tabs.push({ key: 'saved', locked: true });
  }
  if (options.isMedia) {
    tabs.push({ key: 'about' });
  }
  return tabs;
}

/** Convertit une locale courte (`fr`, `en`…) vers un tag BCP-47 pour `Intl`. */
function resolveIntlLocaleTag(locale: string): string {
  return /^en(?:[-_]|$)/i.test(locale.trim()) ? 'en-US' : 'fr';
}

/** Formate un compteur compact localisé (`1,2 k` en FR, `1.2k` en EN). */
export function formatProfileMetric(value: number, locale: string): string {
  const safe = Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0;
  return formatCompactCount(safe, { locale });
}

/** Formate un revenu MRR (en centimes) de façon compacte sans décimale superflue. */
export function formatRevenueMetric(mrrCents: number, locale: string): string {
  const safe = Number.isFinite(mrrCents) && mrrCents > 0 ? mrrCents / 100 : 0;
  return formatCurrency(safe, {
    currency: 'EUR',
    locale: resolveIntlLocaleTag(locale),
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
}

/** Formate un prix d'abonnement (en centimes) avec 2 décimales localisées. */
export function formatTierPrice(priceCents: number, locale: string): string {
  const safe = Number.isFinite(priceCents) && priceCents > 0 ? priceCents / 100 : 0;
  return formatCurrency(safe, {
    currency: 'EUR',
    locale: resolveIntlLocaleTag(locale),
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** Extrait un nom d'hôte lisible depuis une URL (sans protocole ni `www.`). */
export function extractDomainLabel(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return trimmed.replace(/^https?:\/\//i, '').replace(/^www\./i, '');
  }
}

/** Résout le handle public canonique d'un profil. */
export function resolveProfileHandle(
  profile: Pick<PublicProfileData, 'subdomain' | 'slug'>
): string {
  return (profile.subdomain || profile.slug || '').replace(/^@/, '');
}

/** Détermine si le profil courant appartient à l'utilisateur connecté. */
export function isOwnProfile(
  profile: PublicProfileData | null | undefined,
  me:
    { id?: string | null; publisherId?: string | null; username?: string | null } | null | undefined
): boolean {
  if (!profile || !me) return false;
  const handle = resolveProfileHandle(profile).toLowerCase();
  const slug = (profile.slug || '').toLowerCase();
  const myUsername = (me.username || '').toLowerCase();

  return Boolean(
    (me.id && (me.id === profile.id || me.id === profile.ownerUserId)) ||
    (me.publisherId && me.publisherId === profile.id) ||
    (myUsername && (myUsername === handle || (slug && myUsername === slug)))
  );
}

/** Calcule le libellé de compteur affiché dans le header replié (`Nom · N pensées`). */
export function resolveHeaderSubtitleCount(params: {
  thoughtsCount: number;
  hasMoreThoughts: boolean;
  articlesCount: number;
  locale: string;
  singularThought: string;
  pluralThoughts: string;
  singularArticle: string;
  pluralArticles: string;
}): string {
  const {
    thoughtsCount,
    hasMoreThoughts,
    articlesCount,
    locale,
    singularThought,
    pluralThoughts,
    singularArticle,
    pluralArticles,
  } = params;

  if (thoughtsCount > 0) {
    const formatted = `${formatProfileMetric(thoughtsCount, locale)}${hasMoreThoughts ? '+' : ''}`;
    const word = thoughtsCount === 1 && !hasMoreThoughts ? singularThought : pluralThoughts;
    return `${formatted} ${word}`;
  }

  const formattedArticles = formatProfileMetric(articlesCount, locale);
  const articleWord = articlesCount === 1 ? singularArticle : pluralArticles;
  return `${formattedArticles} ${articleWord}`;
}
