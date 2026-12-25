// =====================================================================
// 👋 @qoe/config/welcome — parcours d'accueil public (première visite)
// =====================================================================
// Contenu simple et versionné : la visite guidée n'a besoin d'aucune base
// ni service externe. Les identifiants reprennent ceux des catégories du
// fil public pour que la sélection reste lisible et portable.
// =====================================================================

export type WelcomeLocale = 'fr' | 'en';

export interface WelcomeInterest {
  id: string;
  label: Record<WelcomeLocale, string>;
}

export const WELCOME_INTERESTS: readonly WelcomeInterest[] = [
  { id: 'tech', label: { fr: 'Tech & IA', en: 'Tech & AI' } },
  { id: 'economy', label: { fr: 'Économie & finance', en: 'Economy & finance' } },
  { id: 'society', label: { fr: 'Société & géopolitique', en: 'Society & geopolitics' } },
  { id: 'culture', label: { fr: 'Culture & création', en: 'Culture & creation' } },
  { id: 'mind', label: { fr: 'Philosophie & esprit', en: 'Philosophy & mind' } },
  { id: 'science', label: { fr: 'Sciences & espace', en: 'Science & space' } },
] as const;

export const WELCOME_MAX_INTERESTS = 4;
export const WELCOME_STORAGE_KEY = 'qoe_welcome_v1';
export const WELCOME_VERSION = 1 as const;

export type WelcomeStatus = 'done' | 'dismissed';

export interface WelcomeState {
  version: typeof WELCOME_VERSION;
  status: WelcomeStatus;
  theme?: 'light' | 'dark';
  interests: string[];
}

const KNOWN_INTERESTS = new Set(WELCOME_INTERESTS.map((interest) => interest.id));

/** Localise le libellé d'un centre d'intérêt. */
export function welcomeInterestLabel(id: string, locale: WelcomeLocale): string {
  const interest = WELCOME_INTERESTS.find((item) => item.id === id);
  if (!interest) return id;
  return interest.label[locale] ?? interest.label.fr;
}

/** Ajoute ou retire un centre d'intérêt, sans dépasser le plafond. */
export function toggleWelcomeInterest(
  current: readonly string[],
  id: string,
  max = WELCOME_MAX_INTERESTS
): string[] {
  if (!KNOWN_INTERESTS.has(id)) return [...current];
  if (current.includes(id)) return current.filter((item) => item !== id);
  if (current.length >= max) return [...current];
  return [...current, id];
}

/**
 * Valide l'état mémorisé. Une valeur héritée, corrompue ou d'une autre
 * version vaut `null` : le visiteur revoit la visite guidée plutôt que de
 * subir un état incohérent.
 */
export function normalizeWelcomeState(raw: unknown): WelcomeState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (record.version !== WELCOME_VERSION) return null;
  if (record.status !== 'done' && record.status !== 'dismissed') return null;

  const theme = record.theme === 'light' || record.theme === 'dark' ? record.theme : undefined;
  const rawInterests = Array.isArray(record.interests) ? record.interests : [];
  const interests: string[] = [];
  for (const value of rawInterests) {
    if (typeof value !== 'string' || !KNOWN_INTERESTS.has(value)) continue;
    if (interests.includes(value)) continue;
    interests.push(value);
    if (interests.length >= WELCOME_MAX_INTERESTS) break;
  }

  return {
    version: WELCOME_VERSION,
    status: record.status,
    ...(theme ? { theme } : {}),
    interests,
  };
}

export function parseWelcomeState(raw: string | null): WelcomeState | null {
  if (!raw) return null;
  try {
    return normalizeWelcomeState(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export function serializeWelcomeState(state: WelcomeState): string {
  const normalized = normalizeWelcomeState(state);
  if (!normalized) {
    return JSON.stringify({ version: WELCOME_VERSION, status: state.status, interests: [] });
  }
  return JSON.stringify(normalized);
}
