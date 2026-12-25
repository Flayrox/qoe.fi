// =====================================================================
// 🔢 numbers.ts — Formatage compact des nombres (port Bluesky & analytics)
// =====================================================================

import { i18n } from '@lingui/core';

export interface FormatCountOptions {
  locale?: 'fr' | 'en';
  /** Séparateur entre le chiffre et le symbole d'unité (défaut: espace insécable ou espace) */
  space?: boolean;
}

/**
 * Notation compacte localisée (1.2k, 3.4M, 1.5Md…) — tronquée, pas arrondie.
 * Supporte le français ('k', 'M', 'Md') et l'anglais ('k', 'M', 'B').
 */
export function formatCount(num: number, options: FormatCountOptions = {}): string {
  // `Number.isFinite` et pas `Number.isNaN` : `Infinity` sortait en
  // « Infinity Md » puis « -Infinity Md ».
  if (typeof num !== 'number' || !Number.isFinite(num)) {
    return '0';
  }

  const isNegative = num < 0;
  const abs = Math.abs(num);

  if (abs < 1000) {
    return String(num);
  }

  const { locale = 'fr', space = true } = options;
  const sep = space ? ' ' : '';

  const units =
    locale === 'fr'
      ? [
          { value: 1e9, symbol: 'Md' },
          { value: 1e6, symbol: 'M' },
          { value: 1e3, symbol: 'k' },
        ]
      : [
          { value: 1e9, symbol: 'B' },
          { value: 1e6, symbol: 'M' },
          { value: 1e3, symbol: 'k' },
        ];

  for (const unit of units) {
    if (abs >= unit.value) {
      const truncated = Math.trunc((abs / unit.value) * 10) / 10;
      // Supprime le « .0 » superflu : 1.0k → 1k
      const str = truncated.toFixed(1).replace(/\.0$/, '');
      const prefix = isNegative ? '-' : '';
      return `${prefix}${str}${sep}${unit.symbol}`;
    }
  }

  return String(num);
}

export interface FormatCompactCountOptions {
  /** Locale cible (`'fr'`, `'fr-FR'`, `'en'`, `'en-US'`… Défaut : `i18n.locale || 'fr'`). */
  locale?: string;
}

const COMPACT_UNITS_FR = [
  { value: 1e9, symbol: 'Md' },
  { value: 1e6, symbol: 'M' },
  { value: 1e3, symbol: 'k' },
] as const;

const COMPACT_UNITS_EN = [
  { value: 1e9, symbol: 'B' },
  { value: 1e6, symbol: 'M' },
  { value: 1e3, symbol: 'k' },
] as const;

/**
 * Notation compacte typographiquement exacte pour les compteurs mobiles :
 * - FR : virgule décimale + espace fine insécable (`1,2\u202Fk`, `3,4\u202FM`, `1,5\u202FMd`)
 * - EN : point décimal sans espace (`1.2k`, `3.4M`, `1.5B`)
 *
 * Complète `formatCount` sans altérer le format historique web.
 */
export function formatCompactCount(num: number, options: FormatCompactCountOptions = {}): string {
  if (typeof num !== 'number' || !Number.isFinite(num)) {
    return '0';
  }

  const isNegative = num < 0;
  const abs = Math.abs(num);

  if (abs < 1000) {
    return String(num);
  }

  const locale = options.locale?.trim() || i18n.locale || 'fr';
  const english = /^en(?:[-_]|$)/i.test(locale);
  const units = english ? COMPACT_UNITS_EN : COMPACT_UNITS_FR;
  const sep = english ? '' : '\u202F';

  for (const unit of units) {
    if (abs >= unit.value) {
      const truncated = Math.trunc((abs / unit.value) * 10) / 10;
      const raw = truncated.toFixed(1).replace(/\.0$/, '');
      const formatted = english ? raw : raw.replace('.', ',');
      const prefix = isNegative ? '-' : '';
      return `${prefix}${formatted}${sep}${unit.symbol}`;
    }
  }

  return String(num);
}

/**
 * Calcule et arrondit un pourcentage de manière sécurisée (évite division par zéro).
 */
export function formatPercentage(
  value: number,
  total: number,
  options: { decimals?: number } = {}
): number {
  if (
    typeof value !== 'number' ||
    typeof total !== 'number' ||
    !Number.isFinite(value) ||
    !Number.isFinite(total) ||
    total <= 0
  ) {
    return 0;
  }

  const { decimals = 0 } = options;
  // `10 ** NaN` propageait `NaN` ; une précision négative tronquait à zéro.
  const precision = Number.isFinite(decimals) ? Math.min(Math.max(0, Math.trunc(decimals)), 6) : 0;
  const ratio = (value / total) * 100;
  const factor = 10 ** precision;
  return Math.round(ratio * factor) / factor;
}
