import { describe, expect, it } from 'vitest';
import type { AppNotification } from '@qoe/sdk/mobile';

import {
  classifyNotificationDate,
  flattenNotificationSections,
  formatNotificationCopy,
  groupNotificationsByDate,
  resolveNotificationTarget,
  resolveNotificationThumbnailUrl,
} from './notification-groups';

function makeNotification(overrides: Partial<AppNotification> = {}): AppNotification {
  return {
    id: 'n-1',
    type: 'LIKE',
    isRead: false,
    createdAt: '2026-12-25T10:00:00.000Z',
    thoughtId: 't-1',
    articleId: null,
    thought: { id: 't-1', content: 'Une pensée', createdAt: '2026-12-25T09:00:00.000Z' },
    article: null,
    publisher: null,
    senders: [
      {
        id: 'u-1',
        name: 'Jean',
        username: 'jean',
        logoUrl: null,
        isCertified: false,
        type: 'PERSONAL',
      },
    ],
    totalCount: 1,
    ...overrides,
  };
}

describe('notification-groups — groupement temporel', () => {
  const now = new Date(2026, 11, 25, 18, 0, 0); // 25 déc 2026 18:00 local

  it('classe aujourd’hui, hier, 7 derniers jours et plus tôt', () => {
    expect(classifyNotificationDate(new Date(2026, 11, 25, 0, 5, 0), now)).toBe('today');
    expect(classifyNotificationDate(new Date(2026, 11, 24, 23, 55, 0), now)).toBe('yesterday');
    expect(classifyNotificationDate(new Date(2026, 11, 19, 12, 0, 0), now)).toBe('last_7_days');
    expect(classifyNotificationDate(new Date(2026, 11, 18, 12, 0, 0), now)).toBe('earlier');
    expect(classifyNotificationDate('date-invalide', now)).toBe('earlier');
  });

  it('regroupe sans sections vides et conserve l’ordre interne', () => {
    const today1 = makeNotification({
      id: 't1',
      createdAt: new Date(2026, 11, 25, 17, 0, 0).toISOString(),
    });
    const today2 = makeNotification({
      id: 't2',
      createdAt: new Date(2026, 11, 25, 9, 0, 0).toISOString(),
    });
    const earlier = makeNotification({
      id: 'e1',
      createdAt: new Date(2026, 11, 1, 10, 0, 0).toISOString(),
    });

    const sections = groupNotificationsByDate([today1, today2, earlier], now);
    expect(sections.map((s) => s.key)).toEqual(['today', 'earlier']);
    expect(sections[0].items.map((n) => n.id)).toEqual(['t1', 't2']);
    expect(sections[1].items.map((n) => n.id)).toEqual(['e1']);

    const flat = flattenNotificationSections(sections);
    expect(flat.map((x) => `${x.kind}:${x.id}`)).toEqual([
      'header:section:today',
      'item:t1',
      'item:t2',
      'header:section:earlier',
      'item:e1',
    ]);
  });
});

describe('notification-groups — grammaire singulier / pluriel', () => {
  it('accorde au singulier pour un seul expéditeur', () => {
    const copy = formatNotificationCopy(makeNotification({ type: 'LIKE', totalCount: 1 }), {
      locale: 'fr',
    });
    expect(copy.isPlural).toBe(false);
    expect(copy.actors).toBe('Jean');
    expect(copy.action).toBe('a aimé votre pensée');
    expect(copy.full).toBe('Jean a aimé votre pensée');
  });

  it('accorde au pluriel pour deux expéditeurs nommés', () => {
    const copy = formatNotificationCopy(
      makeNotification({
        type: 'REPLY',
        totalCount: 2,
        senders: [
          { id: 'u-1', name: 'Jean', username: 'jean', logoUrl: null, isCertified: false },
          { id: 'u-2', name: 'Marie', username: 'marie', logoUrl: null, isCertified: false },
        ],
      }),
      { locale: 'fr' }
    );
    expect(copy.isPlural).toBe(true);
    expect(copy.actors).toBe('Jean et Marie');
    expect(copy.full).toBe('Jean et Marie ont répondu à votre pensée');
  });

  it('accorde avec « et 2 autres » pour 3+ personnes', () => {
    const copy = formatNotificationCopy(
      makeNotification({
        type: 'LIKE',
        totalCount: 3,
        senders: [
          { id: 'u-1', name: 'Jean', username: 'jean', logoUrl: null, isCertified: false },
          { id: 'u-2', name: 'Marie', username: 'marie', logoUrl: null, isCertified: false },
          { id: 'u-3', name: 'Paul', username: 'paul', logoUrl: null, isCertified: false },
        ],
      }),
      { locale: 'fr' }
    );
    expect(copy.isPlural).toBe(true);
    expect(copy.actors).toBe('Jean et 2 autres');
    expect(copy.action).toBe('ont aimé votre pensée');
    expect(copy.full).toBe('Jean et 2 autres ont aimé votre pensée');
  });

  it('gère 1 expéditeur nommé avec totalCount === 2', () => {
    const copy = formatNotificationCopy(makeNotification({ type: 'REPOST', totalCount: 2 }), {
      locale: 'fr',
    });
    expect(copy.actors).toBe('Jean et 1 autre');
    expect(copy.full).toBe('Jean et 1 autre ont repartagé votre pensée');
  });

  it('accorde FOLLOW, MENTION, COMMENT, MEDIA_INVITE et MEDIA_MEMBER_JOINED', () => {
    expect(formatNotificationCopy(makeNotification({ type: 'FOLLOW' })).full).toBe(
      'Jean vous suit'
    );
    expect(formatNotificationCopy(makeNotification({ type: 'FOLLOW', totalCount: 4 })).full).toBe(
      'Jean et 3 autres vous suivent'
    );
    expect(formatNotificationCopy(makeNotification({ type: 'MENTION' })).full).toBe(
      'Jean vous a mentionné'
    );
    expect(formatNotificationCopy(makeNotification({ type: 'COMMENT' })).full).toBe(
      'Jean a commenté votre article'
    );
    expect(formatNotificationCopy(makeNotification({ type: 'MEDIA_INVITE' })).full).toBe(
      'Jean vous invite à rejoindre sa publication'
    );
    expect(
      formatNotificationCopy(makeNotification({ type: 'MEDIA_INVITE', totalCount: 2 })).full
    ).toBe('Jean et 1 autre vous invitent à rejoindre leur publication');
    expect(formatNotificationCopy(makeNotification({ type: 'MEDIA_MEMBER_JOINED' })).full).toBe(
      'Jean a rejoint votre publication'
    );
  });

  it('distingue un like sur un article vs une pensée et supporte l’anglais', () => {
    const articleLike = makeNotification({ type: 'LIKE', thoughtId: null, articleId: 'a-1' });
    expect(formatNotificationCopy(articleLike, { locale: 'fr' }).full).toBe(
      'Jean a aimé votre article'
    );
    expect(formatNotificationCopy(articleLike, { locale: 'en' }).full).toBe(
      'Jean liked your article'
    );
    expect(
      formatNotificationCopy(makeNotification({ type: 'LIKE', totalCount: 3 }), { locale: 'en' })
        .full
    ).toBe('Jean and 2 others liked your thought');
  });
});

describe('notification-groups — résolution des routes', () => {
  it('navigue vers /user/[username] pour FOLLOW', () => {
    const target = resolveNotificationTarget(makeNotification({ type: 'FOLLOW', thoughtId: null }));
    expect(target).toEqual({ pathname: '/user/[username]', params: { username: 'jean' } });
  });

  it('navigue vers /studio/media-admin pour MEDIA_INVITE', () => {
    const target = resolveNotificationTarget(
      makeNotification({ type: 'MEDIA_INVITE', thoughtId: null })
    );
    expect(target).toEqual({ pathname: '/studio/media-admin' });
  });

  it('navigue vers /thought/[id] ou /article/[slug]', () => {
    expect(resolveNotificationTarget(makeNotification({ thoughtId: 't-42' }))).toEqual({
      pathname: '/thought/[id]',
      params: { id: 't-42' },
    });
    expect(
      resolveNotificationTarget(
        makeNotification({
          type: 'COMMENT',
          thoughtId: null,
          articleId: 'a-1',
          article: { id: 'a-1', title: 'Titre', slug: 'mon-article' },
          publisher: { id: 'pub-1', name: 'Qoe', slug: 'qoe' },
        })
      )
    ).toEqual({
      pathname: '/article/[slug]',
      params: { slug: 'mon-article', publisherId: 'pub-1' },
    });
  });

  it('retourne null si aucune cible exploitable', () => {
    expect(
      resolveNotificationTarget(makeNotification({ type: 'FOLLOW', thoughtId: null, senders: [] }))
    ).toBeNull();
  });

  it('détecte une miniature optionnelle si présente', () => {
    expect(resolveNotificationThumbnailUrl(makeNotification())).toBeNull();
    expect(
      resolveNotificationThumbnailUrl(
        makeNotification({
          article: {
            id: 'a-1',
            title: 'Essai',
            slug: 'essai',
            coverUrl: 'https://cdn.example/cover.jpg',
          } as AppNotification['article'],
        })
      )
    ).toBe('https://cdn.example/cover.jpg');
  });
});
