// =====================================================================
// 📰 article.ts — Schémas d'articles et de métadonnées éditoriales
// =====================================================================

import { singleLineText } from './common';
import { CONTENT_LIMITS } from './limits';

/**
 * 📰 Titre d'article (3-200 caractères, mono-ligne, sans caractère de contrôle).
 */
export const articleTitleSchema = singleLineText(
  'Le titre',
  CONTENT_LIMITS.MAX_ARTICLE_TITLE_LENGTH,
  3
);
