import { describe, expect, it } from 'vitest';

import {
  canSubmitSupportTicket,
  localizedSupportArticle,
  supportKindLabel,
  supportStatusTone,
} from './support-helpers';

describe('support-helpers', () => {
  it('résout les libellés de motif et replie proprement sur un motif inconnu', () => {
    expect(supportKindLabel('api_access')).toBe('Accès API');
    expect(supportKindLabel('custom_kind')).toBe('custom_kind');
  });

  it('associe le bon ton aux statuts de ticket', () => {
    expect(supportStatusTone('open')).toBe('warning');
    expect(supportStatusTone('under_review')).toBe('info');
    expect(supportStatusTone('closed')).toBe('neutral');
  });

  it('localise les articles d’aide avec repli FR/EN', () => {
    const article = {
      id: '1',
      slug: 'faq',
      titleFr: 'Titre FR',
      titleEn: 'Title EN',
      bodyFr: 'Corps FR',
      bodyEn: '',
      position: 1,
      published: true,
      createdAt: '',
      updatedAt: '',
    };
    expect(localizedSupportArticle(article, 'fr')).toEqual({
      title: 'Titre FR',
      body: 'Corps FR',
    });
    expect(localizedSupportArticle(article, 'en')).toEqual({
      title: 'Title EN',
      body: 'Corps FR',
    });
  });

  it('valide la longueur minimale et maximale d’un ticket', () => {
    expect(canSubmitSupportTicket('abc', 'Bonjour')).toBe(false);
    expect(canSubmitSupportTicket('Sujet valide', '')).toBe(false);
    expect(canSubmitSupportTicket('Sujet valide', 'Besoin d’aide')).toBe(true);
    expect(canSubmitSupportTicket('a'.repeat(201), 'Besoin d’aide')).toBe(false);
  });
});
