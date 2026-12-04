import { t } from '@lingui/core/macro';

/**
 * Catalogue UI des langues de lecture proposées.
 *
 * Les libellés sont des fonctions : un tableau de chaînes évalué au module
 * resterait figé dans la langue active au premier import. Le backend, lui,
 * valide du BCP-47 générique (voir apps/api/internal/language) : ce catalogue
 * est éditorial, pas une liste blanche.
 */
export const READING_LANGUAGE_OPTIONS: ReadonlyArray<{ code: string; label: () => string }> = [
  { code: 'fr', label: () => t`Français` },
  { code: 'en', label: () => t`English` },
  { code: 'es', label: () => t`Español` },
  { code: 'de', label: () => t`Deutsch` },
  { code: 'it', label: () => t`Italiano` },
  { code: 'pt', label: () => t`Português` },
];

/**
 * Sous-étiquette BCP-47, miroir de `language.Base` côté Go : `fr-CA`, `FR_fr`
 * et `fr` désignent la même langue pour les choix UI comme pour le backend.
 */
export function readingLanguageBase(code: string): string {
  const normalized = code.trim().toLowerCase().replaceAll('_', '-');
  return normalized.split('-')[0] ?? '';
}

/** Vrai si la liste contient déjà cette langue, quelle que soit sa région. */
export function hasReadingLanguage(codes: string[], code: string): boolean {
  const base = readingLanguageBase(code);
  return codes.some((item) => readingLanguageBase(item) === base);
}

/** Libellé d'un code, avec repli lisible pour une langue hors catalogue. */
export function readingLanguageLabel(code: string): string {
  const base = readingLanguageBase(code);
  const option = READING_LANGUAGE_OPTIONS.find((lang) => lang.code === base);
  return option ? option.label() : base.toUpperCase();
}
