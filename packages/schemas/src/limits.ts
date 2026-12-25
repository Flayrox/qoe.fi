// =====================================================================
// 📏 LIMITES DE CONTENU — Une seule définition des bornes de validation
// =====================================================================
// Source unique côté TypeScript : @qoe/config et les schémas Zod lisent ici.
// Les constantes Go équivalentes vivent dans apps/api/internal/antispam (et
// sont exposées par l'API) : docs/SOURCES-DE-VERITE.md décrit la règle.
// =====================================================================

// Limite produit d'une pensée (hors URLs pondérées) : une pensée est courte.
// Les articles gardent leurs propres limites (MAX_ARTICLE_LENGTH).
export const PENSEE_CHAR_LIMIT = 500;

export const CONTENT_LIMITS = {
  PENSEE_CHAR_LIMIT,
  // Identifiants et compte
  MAX_SLUG_LENGTH: 96,
  MAX_ID_LENGTH: 64,
  MAX_EMAIL_LENGTH: 254,
  USERNAME_MIN_LENGTH: 3,
  USERNAME_MAX_LENGTH: 24,
  // Pensées, réponses et signalements
  MAX_POST_LENGTH: 10_000,
  MAX_TAGS_PER_POST: 10,
  MAX_TAG_LENGTH: 40,
  MAX_IMAGES_PER_POST: 8,
  MAX_IMAGE_PAYLOAD_LENGTH: 2000,
  MAX_TRIGGER_WARNING_LENGTH: 120,
  MAX_REPORT_DETAILS_LENGTH: 500,
  // Articles
  MAX_ARTICLE_TITLE_LENGTH: 200,
  MAX_ARTICLE_LENGTH: 500_000,
  // Profil
  MAX_PROFILE_NAME_LENGTH: 120,
  MAX_BIO_LENGTH: 1000,
  MAX_URL_LENGTH: 2000,
  // Pagination
  DEFAULT_PAGE_SIZE: 20,
  MAX_PAGE_SIZE: 100,
} as const;
