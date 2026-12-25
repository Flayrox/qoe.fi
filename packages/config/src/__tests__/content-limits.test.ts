import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONTENT_LIMITS, PENSEE_CHAR_LIMIT } from '@qoe/schemas';
import { LIMITS, LANGUAGE_LABELS, ALL_LANGUAGES } from '../constants';
import { DEFAULT_SERVER_CONTENT_LIMITS, parseServerContentLimits } from '../content-limits';

describe('LIMITS partagées', () => {
  it('config réexporte les mêmes bornes que @qoe/schemas', () => {
    expect(LIMITS.MAX_POST_LENGTH).toBe(CONTENT_LIMITS.MAX_POST_LENGTH);
    expect(LIMITS.MAX_TAGS_PER_POST).toBe(CONTENT_LIMITS.MAX_TAGS_PER_POST);
    expect(LIMITS.MAX_ARTICLE_LENGTH).toBe(CONTENT_LIMITS.MAX_ARTICLE_LENGTH);
    expect(LIMITS.DEFAULT_PAGE_SIZE).toBe(CONTENT_LIMITS.DEFAULT_PAGE_SIZE);
    expect(LIMITS.MAX_PAGE_SIZE).toBe(CONTENT_LIMITS.MAX_PAGE_SIZE);
  });
});

describe('LANGUAGE_LABELS', () => {
  it('couvre chaque langue supportée avec un endonyme', () => {
    for (const lang of ALL_LANGUAGES) {
      expect(LANGUAGE_LABELS[lang]).toBeTruthy();
    }
    expect(LANGUAGE_LABELS.fr).toBe('Français');
    expect(LANGUAGE_LABELS.en).toBe('English');
  });
});

describe('parseServerContentLimits', () => {
  it('lit les seuils exposés par /v1/home/config', () => {
    const parsed = parseServerContentLimits({
      CONTENT_LIMITS: JSON.stringify({
        penseeCharLimit: 600,
        maxThoughtRunes: 8000,
        maxThoughtTags: 12,
        maxTagRunes: 30,
        maxCommentRunes: 3000,
        maxDMRunes: 2500,
        maxArticleTitleRunes: 180,
        maxArticleBodyBytes: 400000,
      }),
    });
    expect(parsed).toEqual({
      penseeCharLimit: 600,
      maxThoughtRunes: 8000,
      maxThoughtTags: 12,
      maxTagRunes: 30,
      maxCommentRunes: 3000,
      maxDMRunes: 2500,
      maxArticleTitleRunes: 180,
      maxArticleBodyBytes: 400000,
    });
  });

  it('expose PENSEE_CHAR_LIMIT = 500 et l’utilise comme défaut', () => {
    expect(PENSEE_CHAR_LIMIT).toBe(500);
    expect(CONTENT_LIMITS.PENSEE_CHAR_LIMIT).toBe(PENSEE_CHAR_LIMIT);
    expect(DEFAULT_SERVER_CONTENT_LIMITS.penseeCharLimit).toBe(PENSEE_CHAR_LIMIT);
  });

  it('reste aligné sur la constante Go MaxPenseeChars (parité client/serveur)', () => {
    const goSource = readFileSync(
      resolve(__dirname, '../../../../apps/api/internal/antispam/antispam.go'),
      'utf8'
    );
    const match = /MaxPenseeChars\s*=\s*(\d+)/.exec(goSource);
    expect(match, 'MaxPenseeChars introuvable dans antispam.go').not.toBeNull();
    expect(Number(match![1])).toBe(PENSEE_CHAR_LIMIT);
  });

  it('retombe sur les défauts sans configuration ou si la charge est invalide', () => {
    expect(parseServerContentLimits(null)).toEqual(DEFAULT_SERVER_CONTENT_LIMITS);
    expect(parseServerContentLimits({})).toEqual(DEFAULT_SERVER_CONTENT_LIMITS);
    expect(parseServerContentLimits({ CONTENT_LIMITS: '{bad' })).toEqual(
      DEFAULT_SERVER_CONTENT_LIMITS
    );
    expect(parseServerContentLimits({ CONTENT_LIMITS: '[]' })).toEqual(
      DEFAULT_SERVER_CONTENT_LIMITS
    );
  });

  it('ignore un champ non entier ou négatif champ par champ', () => {
    const parsed = parseServerContentLimits({
      CONTENT_LIMITS: JSON.stringify({
        maxThoughtRunes: -1,
        maxThoughtTags: 1.5,
        maxTagRunes: '40',
        maxCommentRunes: 2500,
      }),
    });
    expect(parsed.maxThoughtRunes).toBe(DEFAULT_SERVER_CONTENT_LIMITS.maxThoughtRunes);
    expect(parsed.maxThoughtTags).toBe(DEFAULT_SERVER_CONTENT_LIMITS.maxThoughtTags);
    expect(parsed.maxTagRunes).toBe(DEFAULT_SERVER_CONTENT_LIMITS.maxTagRunes);
    expect(parsed.maxCommentRunes).toBe(2500);
    expect(parsed.maxDMRunes).toBe(DEFAULT_SERVER_CONTENT_LIMITS.maxDMRunes);
  });
});
