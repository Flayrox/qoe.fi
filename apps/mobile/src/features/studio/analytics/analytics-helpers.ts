import { formatStudioCount, getActiveLocale } from '@/features/studio/studio-format';
import { t } from '@/lib/i18n';
import type { AnalyticsDailySeriesPoint, AnalyticsProvenanceBucket } from '@qoe/sdk/mobile';

export type AnalyticsWindow = '7d' | '30d' | '90d';
export type AnalyticsTabKey = 'overview' | 'content' | 'audience';

export const ANALYTICS_WINDOWS: readonly {
  key: AnalyticsWindow;
  labelKey: string;
  fallback: string;
}[] = [
  { key: '7d', labelKey: 'studio.analytics_period_7d', fallback: '7j' },
  { key: '30d', labelKey: 'studio.analytics_period_30d', fallback: '30j' },
  { key: '90d', labelKey: 'studio.analytics_period_90d', fallback: '90j' },
];

const TOP_CONTENT_LIMIT = 25;
const READING_QUALITY_SAMPLE_LIMIT = 8;

export interface ReadingQualitySummary {
  /** Pourcentage de lectures profondes (completion >= 75 %). */
  deep: number;
  /** Pourcentage de lectures parcourues (50 % <= completion < 75 %). */
  skim: number;
  /** Pourcentage de rebonds / lectures courtes (completion < 50 %). */
  bounce: number;
  /** Nombre d'articles mesurés ayant un taux de complétion > 0. */
  sampleCount: number;
  /** Moyenne arrondie en % (0..100). */
  avgCompletionPercent: number;
}

export interface BreakdownRow {
  key: string;
  count: number;
  sharePercent: number;
  widthPercent: number;
}

export interface DailySeriesBar {
  day: string;
  count: number;
  heightPercent: number;
}

export interface AudienceBreakdown {
  total: number;
  active: number;
  premium: number;
  free: number;
  premiumSharePercent: number;
  freeSharePercent: number;
  activeRatePercent: number;
}

// ─── Helpers purs (exportés & testés dans studio-analytics.test.ts) ──

/** Valide une période analytics (`7d` | `30d` | `90d`), défaut `30d`. */
export function normalizeAnalyticsPeriod(value?: string | null): AnalyticsWindow {
  if (value === '7d' || value === '30d' || value === '90d') return value;
  return '30d';
}

/** Normalise un taux (ratio 0..1 ou déjà en 0..100) en entier 0..100. */
export function normalizePercent(value: number | null | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0;
  const scaled = value <= 1 ? value * 100 : value;
  return Math.min(100, Math.max(0, Math.round(scaled)));
}

/** Formate une durée en secondes (`45 s`, `2 min 5 s`, `1 h 10 min`). */
export function formatDurationCompact(seconds: number | null | undefined): string {
  const safe =
    typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0
      ? Math.round(seconds)
      : 0;
  if (safe < 60) return `${safe} s`;
  if (safe < 3600) {
    const mins = Math.floor(safe / 60);
    const rem = safe % 60;
    return rem > 0 ? `${mins} min ${rem} s` : `${mins} min`;
  }
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  return mins > 0 ? `${hours} h ${mins} min` : `${hours} h`;
}

/** Pourcentage formaté dans la locale active. */
export function formatPercentLocalized(value: number | null | undefined): string {
  const pct = normalizePercent(value);
  const locale = getActiveLocale();
  try {
    return new Intl.NumberFormat(locale, {
      style: 'percent',
      maximumFractionDigits: 0,
    }).format(pct / 100);
  } catch {
    return `${pct}%`;
  }
}

/** Largeur proportionnelle d'une barre (0..100) avec plancher visuel si > 0. */
export function computeBarWidthPercent(value: number, max: number): number {
  if (!Number.isFinite(value) || value <= 0 || !Number.isFinite(max) || max <= 0) return 0;
  const raw = (value / max) * 100;
  return Math.min(100, Math.max(4, Math.round(raw)));
}

/**
 * Agrège des `completionRate` réels en répartition `deep / skim / bounce`.
 * Seuils alignés sur le contrat Go (`>= 0.75` deep, `>= 0.50` skim, `< 0.50` bounce).
 * Garantit que `deep + skim + bounce === 100` dès qu'un article est mesuré.
 */
export function computeReadingQuality(rates: readonly number[]): ReadingQualitySummary {
  const valid = rates
    .filter((r) => typeof r === 'number' && Number.isFinite(r) && r > 0)
    .map((r) => (r <= 1 ? r : Math.min(1, r / 100)));

  if (valid.length === 0) {
    return { deep: 0, skim: 0, bounce: 0, sampleCount: 0, avgCompletionPercent: 0 };
  }

  let deepCount = 0;
  let skimCount = 0;
  let sum = 0;

  for (const rate of valid) {
    sum += rate;
    if (rate >= 0.75) {
      deepCount += 1;
    } else if (rate >= 0.5) {
      skimCount += 1;
    }
  }

  const total = valid.length;
  const deep = Math.round((deepCount / total) * 100);
  const skim = Math.round((skimCount / total) * 100);
  const bounce = Math.max(0, 100 - deep - skim);
  const avgCompletionPercent = Math.min(100, Math.round((sum / total) * 100));

  return { deep, skim, bounce, sampleCount: total, avgCompletionPercent };
}

/** Trie et convertit des buckets de provenance en lignes avec part % et barre. */
export function computeBreakdownRows(
  buckets: readonly AnalyticsProvenanceBucket[] | null | undefined,
  limit = 6
): BreakdownRow[] {
  if (!buckets || buckets.length === 0) return [];
  const cleaned = buckets
    .filter((b) => b && typeof b.count === 'number' && Number.isFinite(b.count) && b.count > 0)
    .map((b) => ({ key: b.key?.trim() || 'direct', count: b.count }))
    .sort((a, b) => b.count - a.count);

  if (cleaned.length === 0) return [];
  const total = cleaned.reduce((acc, item) => acc + item.count, 0);
  const max = cleaned[0].count;
  const capped = cleaned.slice(0, Math.max(1, limit));

  return capped.map((item) => ({
    key: item.key,
    count: item.count,
    sharePercent: total > 0 ? Math.round((item.count / total) * 100) : 0,
    widthPercent: computeBarWidthPercent(item.count, max),
  }));
}

/** Normalise une série quotidienne en barres verticales proportionnelles. */
export function buildDailySeriesBars(
  points: readonly AnalyticsDailySeriesPoint[] | null | undefined,
  maxBars = 30
): DailySeriesBar[] {
  if (!points || points.length === 0) return [];
  const sliced = points.slice(-Math.max(1, maxBars)).map((point) => ({
    day: point.day,
    count:
      typeof point.count === 'number' && Number.isFinite(point.count) && point.count > 0
        ? point.count
        : 0,
  }));
  const max = sliced.reduce((acc, item) => Math.max(acc, item.count), 0);

  return sliced.map((item) => ({
    day: item.day,
    count: item.count,
    heightPercent: max > 0 ? computeBarWidthPercent(item.count, max) : 0,
  }));
}

/** Calcule les parts gratuit/payant et le taux d'abonnés actifs. */
export function computeAudienceBreakdown(
  total: number,
  active: number,
  premium: number
): AudienceBreakdown {
  const safeTotal = Number.isFinite(total) && total > 0 ? Math.round(total) : 0;
  const safeActive =
    Number.isFinite(active) && active > 0 ? Math.min(safeTotal, Math.round(active)) : 0;
  const safePremium =
    Number.isFinite(premium) && premium > 0 ? Math.min(safeTotal, Math.round(premium)) : 0;
  const free = Math.max(0, safeTotal - safePremium);

  if (safeTotal === 0) {
    return {
      total: 0,
      active: 0,
      premium: 0,
      free: 0,
      premiumSharePercent: 0,
      freeSharePercent: 0,
      activeRatePercent: 0,
    };
  }

  const premiumSharePercent = Math.round((safePremium / safeTotal) * 100);
  const freeSharePercent = Math.max(0, 100 - premiumSharePercent);
  const activeRatePercent = Math.round((safeActive / safeTotal) * 100);

  return {
    total: safeTotal,
    active: safeActive,
    premium: safePremium,
    free,
    premiumSharePercent,
    freeSharePercent,
    activeRatePercent,
  };
}

export function sourceDisplayLabel(rawKey: string): string {
  const normalized = rawKey.trim().toLowerCase();
  if (!normalized || normalized === 'direct' || normalized === 'none') {
    return t('studio.analytics_source_direct', 'Accès direct');
  }
  if (normalized === 'organic' || normalized === 'search') {
    return t('studio.analytics_source_search', 'Recherche');
  }
  if (normalized === 'social') {
    return t('studio.analytics_source_social', 'Réseaux sociaux');
  }
  if (normalized === 'newsletter' || normalized === 'email') {
    return t('studio.analytics_source_newsletter', 'Newsletter');
  }
  if (normalized === 'referral') {
    return t('studio.analytics_source_referral', 'Sites référents');
  }
  return rawKey;
}

export function formatShortDay(isoDay: string): string {
  if (!isoDay) return '';
  const parsed = new Date(isoDay.length === 10 ? `${isoDay}T12:00:00Z` : isoDay);
  if (Number.isNaN(parsed.getTime())) return isoDay.slice(-5);
  try {
    return new Intl.DateTimeFormat(getActiveLocale(), {
      day: 'numeric',
      month: 'short',
    }).format(parsed);
  } catch {
    return isoDay.slice(5);
  }
}

// ─── Sous-composants visuels ─────────────────────────────────────────
