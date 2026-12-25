import { describe, expect, it } from 'vitest';
import type { Conversation, DirectMessage } from '@qoe/sdk/mobile';

import {
  BUBBLE_GAP_GROUPED,
  BUBBLE_GAP_SEPARATED,
  BUBBLE_RADIUS_OUTER,
  BUBBLE_RADIUS_STACKED,
  filterConversations,
  formatMessageDateSeparator,
  resolveBubbleMeta,
} from './message-groups';

function msg(id: string, senderId: string, createdAt: string, content = 'hi'): DirectMessage {
  return { id, senderId, createdAt, content };
}

function conv(
  id: string,
  name: string | null,
  username: string | null,
  lastContent: string | null
): Conversation {
  return {
    id,
    participant: { id: `u-${id}`, name, username, logoUrl: null, isCertified: false },
    unreadCount: 0,
    lastReadAt: null,
    lastMessage: lastContent
      ? {
          id: `m-${id}`,
          content: lastContent,
          senderId: `u-${id}`,
          createdAt: '2026-12-25T10:00:00.000Z',
        }
      : null,
    createdAt: '2026-12-25T09:00:00.000Z',
  };
}

describe('message-groups — bulles groupées & séparateurs de date', () => {
  const isMine = (m: DirectMessage) => m.senderId === 'me';

  it('groupe les messages consécutifs du même auteur à moins de 3 minutes', () => {
    // Liste inversée : index 0 = le plus récent (bas de l'écran)
    const messages = [
      msg('m3', 'me', '2026-12-25T10:02:30.000Z'), // bas
      msg('m2', 'me', '2026-12-25T10:01:00.000Z'), // milieu
      msg('m1', 'me', '2026-12-25T10:00:00.000Z'), // haut
    ];

    const bottom = resolveBubbleMeta(messages, 0, isMine);
    const middle = resolveBubbleMeta(messages, 1, isMine);
    const top = resolveBubbleMeta(messages, 2, isMine);

    expect(top.position).toBe('top');
    expect(top.showDateSeparator).toBe(true);
    expect(top.gapTop).toBe(BUBBLE_GAP_SEPARATED);
    expect(top.radii).toEqual({
      borderTopLeftRadius: BUBBLE_RADIUS_OUTER,
      borderBottomLeftRadius: BUBBLE_RADIUS_OUTER,
      borderTopRightRadius: BUBBLE_RADIUS_OUTER,
      borderBottomRightRadius: BUBBLE_RADIUS_STACKED,
    });

    expect(middle.position).toBe('middle');
    expect(middle.showDateSeparator).toBe(false);
    expect(middle.gapTop).toBe(BUBBLE_GAP_GROUPED);
    expect(middle.radii.borderTopRightRadius).toBe(BUBBLE_RADIUS_STACKED);
    expect(middle.radii.borderBottomRightRadius).toBe(BUBBLE_RADIUS_STACKED);

    expect(bottom.position).toBe('bottom');
    expect(bottom.showDateSeparator).toBe(false);
    expect(bottom.gapTop).toBe(BUBBLE_GAP_GROUPED);
    expect(bottom.radii.borderTopRightRadius).toBe(BUBBLE_RADIUS_STACKED);
    expect(bottom.radii.borderBottomRightRadius).toBe(BUBBLE_RADIUS_OUTER);
  });

  it('casse le groupe dès que l’écart atteint 3 min, change d’auteur ou de jour', () => {
    const messages = [
      msg('m4', 'other', new Date(2026, 11, 25, 10, 6, 0).toISOString()),
      msg('m3', 'me', new Date(2026, 11, 25, 10, 5, 30).toISOString()),
      msg('m2', 'me', new Date(2026, 11, 25, 10, 2, 0).toISOString()), // >= 3 min de m3
      msg('m1', 'me', new Date(2026, 11, 24, 23, 59, 30).toISOString()), // jour civil local précédent
    ];

    expect(resolveBubbleMeta(messages, 0, isMine).position).toBe('single');
    expect(resolveBubbleMeta(messages, 1, isMine).position).toBe('single');
    expect(resolveBubbleMeta(messages, 2, isMine).showDateSeparator).toBe(true);
    expect(resolveBubbleMeta(messages, 2, isMine).position).toBe('single');
    expect(resolveBubbleMeta(messages, 3, isMine).showDateSeparator).toBe(true);
  });

  it('adapte les coins gauches pour les messages reçus', () => {
    const messages = [
      msg('m2', 'other', '2026-12-25T10:01:00.000Z'),
      msg('m1', 'other', '2026-12-25T10:00:00.000Z'),
    ];
    expect(resolveBubbleMeta(messages, 1, isMine).radii).toEqual({
      borderTopRightRadius: BUBBLE_RADIUS_OUTER,
      borderBottomRightRadius: BUBBLE_RADIUS_OUTER,
      borderTopLeftRadius: BUBBLE_RADIUS_OUTER,
      borderBottomLeftRadius: BUBBLE_RADIUS_STACKED,
    });
    expect(resolveBubbleMeta(messages, 0, isMine).radii).toEqual({
      borderTopRightRadius: BUBBLE_RADIUS_OUTER,
      borderBottomRightRadius: BUBBLE_RADIUS_OUTER,
      borderTopLeftRadius: BUBBLE_RADIUS_STACKED,
      borderBottomLeftRadius: BUBBLE_RADIUS_OUTER,
    });
  });

  it('formate les séparateurs Aujourd’hui, Hier et date localisée', () => {
    const now = new Date(2026, 11, 25, 14, 0, 0);
    expect(
      formatMessageDateSeparator(new Date(2026, 11, 25, 9, 0, 0), {
        locale: 'fr',
        todayLabel: 'Aujourd’hui',
        yesterdayLabel: 'Hier',
        now,
      })
    ).toBe('Aujourd’hui');
    expect(
      formatMessageDateSeparator(new Date(2026, 11, 24, 22, 0, 0), {
        locale: 'fr',
        todayLabel: 'Aujourd’hui',
        yesterdayLabel: 'Hier',
        now,
      })
    ).toBe('Hier');
    expect(
      formatMessageDateSeparator(new Date(2026, 5, 12, 10, 0, 0), {
        locale: 'fr',
        todayLabel: 'Aujourd’hui',
        yesterdayLabel: 'Hier',
        now,
      })
    ).toContain('juin');
    expect(
      formatMessageDateSeparator(new Date(2025, 5, 12, 10, 0, 0), {
        locale: 'fr',
        todayLabel: 'Aujourd’hui',
        yesterdayLabel: 'Hier',
        now,
      })
    ).toContain('2025');
    expect(
      formatMessageDateSeparator('pas-une-date', {
        locale: 'fr',
        todayLabel: 'Aujourd’hui',
        yesterdayLabel: 'Hier',
        now,
      })
    ).toBe('');
  });
});

describe('message-groups — filtrage des conversations', () => {
  const list = [
    conv('1', 'Claire Dubois', 'claired', 'Merci pour ton article !'),
    conv('2', 'Studio Horizon', 'horizon', 'On publie demain matin'),
    conv('3', 'Paul Martin', 'pmartin', null),
  ];

  it('retourne toute la liste pour une requête vide', () => {
    expect(filterConversations(list, '   ')).toHaveLength(3);
  });

  it('filtre par nom, @handle et extrait du dernier message', () => {
    expect(filterConversations(list, 'claire').map((c) => c.id)).toEqual(['1']);
    expect(filterConversations(list, '@horizon').map((c) => c.id)).toEqual(['2']);
    expect(filterConversations(list, 'article').map((c) => c.id)).toEqual(['1']);
    expect(filterConversations(list, 'introuvable')).toEqual([]);
  });
});
