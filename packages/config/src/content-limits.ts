// =====================================================================
// 📏 @qoe/config/content-limits — seuils de contenu lus depuis l'API
// =====================================================================
// L'API Go (apps/api/internal/antispam) est la source de vérité des bornes
// métier. Elle expose ses valeurs dans la clé CONTENT_LIMITS de
// GET /v1/home/config. Le client lit cette clé et retombe sur les mêmes
// valeurs par défaut (alignées sur @qoe/schemas) si l'API est absente ou
// renvoie une charge malformée : jamais de seuil recopié dans un composant.
// =====================================================================

import { CONTENT_LIMITS, PENSEE_CHAR_LIMIT } from '@qoe/schemas';

export interface ServerContentLimits {
  penseeCharLimit: number;
  maxThoughtRunes: number;
  maxThoughtTags: number;
  maxTagRunes: number;
  maxCommentRunes: number;
  maxDMRunes: number;
  maxArticleTitleRunes: number;
  maxArticleBodyBytes: number;
}

export const DEFAULT_SERVER_CONTENT_LIMITS: ServerContentLimits = {
  penseeCharLimit: PENSEE_CHAR_LIMIT,
  maxThoughtRunes: CONTENT_LIMITS.MAX_POST_LENGTH,
  maxThoughtTags: CONTENT_LIMITS.MAX_TAGS_PER_POST,
  maxTagRunes: CONTENT_LIMITS.MAX_TAG_LENGTH,
  maxCommentRunes: 4000,
  maxDMRunes: 4000,
  maxArticleTitleRunes: CONTENT_LIMITS.MAX_ARTICLE_TITLE_LENGTH,
  maxArticleBodyBytes: 512 * 1024,
};

const FIELDS: ReadonlyArray<keyof ServerContentLimits> = [
  'penseeCharLimit',
  'maxThoughtRunes',
  'maxThoughtTags',
  'maxTagRunes',
  'maxCommentRunes',
  'maxDMRunes',
  'maxArticleTitleRunes',
  'maxArticleBodyBytes',
];

function positiveInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;
}

/**
 * Lit la clé CONTENT_LIMITS de `/v1/home/config` (map clé → valeur JSON).
 * Chaque champ manquant ou invalide retombe individuellement sur le défaut.
 */
export function parseServerContentLimits(
  config: Record<string, string> | null | undefined
): ServerContentLimits {
  const out: ServerContentLimits = { ...DEFAULT_SERVER_CONTENT_LIMITS };
  const raw = config?.CONTENT_LIMITS;
  if (!raw) return out;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return out;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return out;
  const record = parsed as Record<string, unknown>;
  for (const field of FIELDS) {
    const value = positiveInt(record[field]);
    if (value !== null) out[field] = value;
  }
  return out;
}
