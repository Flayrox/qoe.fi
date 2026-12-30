// =====================================================================
// 🧪 actions newsletters — normalisation des statistiques de clics
// =====================================================================
// La lecture Go peut rendre des champs absents ou nuls : l'action normalise
// des tableaux vides et des zéros, et une panne reste une lecture indisponible
// (jamais une exception qui casse la page newsletters).
// =====================================================================

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  goFetch: vi.fn(),
  getUser: vi.fn(),
  getActiveWorkspace: vi.fn(),
}));

vi.mock('@qoe/supabase/server', () => ({
  createClient: () => ({ auth: { getUser: mocks.getUser } }),
}));
vi.mock('@/lib/active-workspace', () => ({
  getActiveWorkspace: mocks.getActiveWorkspace,
}));
vi.mock('@qoe/sdk/actions/utils/go-client', () => ({
  goFetch: mocks.goFetch,
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import {
  createNewsletterAction,
  getNewsletterClickStatsAction,
  getNewsletterSenderAction,
  listNewsletterArticlesAction,
} from '../actions';

describe('getNewsletterClickStatsAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'user_1' } } });
    mocks.getActiveWorkspace.mockResolvedValue({ publisherId: 'pub_test', name: 'Test' });
  });

  it('normalise les totaux, liens et messages', async () => {
    mocks.goFetch.mockResolvedValue({
      clicks: 12,
      uniqueRecipients: 5,
      links: [{ url: 'https://exemple.test/a', clicks: 8, uniqueRecipients: 4 }],
      messages: [
        {
          messageType: 'newsletter_issue',
          messageId: 'issue_1',
          title: 'Lettre',
          clicks: 12,
          uniqueRecipients: 5,
        },
      ],
    });
    const res = await getNewsletterClickStatsAction();
    expect(mocks.goFetch).toHaveBeenCalledWith('/v1/newsletters/stats?publisherId=pub_test');
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.stats.clicks).toBe(12);
      expect(res.stats.uniqueRecipients).toBe(5);
      expect(res.stats.links).toEqual([
        { url: 'https://exemple.test/a', clicks: 8, uniqueRecipients: 4 },
      ]);
      expect(res.stats.messages[0]).toMatchObject({
        messageType: 'newsletter_issue',
        messageId: 'issue_1',
        title: 'Lettre',
      });
    }
  });

  it('rend des zéros et des listes vides quand la réponse est partielle', async () => {
    mocks.goFetch.mockResolvedValue({ clicks: 'n/a', links: null });
    const res = await getNewsletterClickStatsAction();
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.stats).toEqual({ clicks: 0, uniqueRecipients: 0, links: [], messages: [] });
    }
  });

  it('signale une lecture indisponible sans lever', async () => {
    mocks.goFetch.mockRejectedValue(new Error('API down'));
    const res = await getNewsletterClickStatsAction();
    expect(res.success).toBe(false);
    if (!res.success) expect(res.error).toContain('API down');
  });
});

describe('listNewsletterArticlesAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'user_1' } } });
    mocks.getActiveWorkspace.mockResolvedValue({ publisherId: 'pub_test', name: 'Test' });
  });

  it('liste les articles publiés rattachables avec leur URL', async () => {
    mocks.goFetch.mockResolvedValue({
      items: [{ id: 'a1', title: 'Titre', excerpt: 'Extrait', url: 'https://exemple.test/a' }],
    });
    const res = await listNewsletterArticlesAction();
    expect(mocks.goFetch).toHaveBeenCalledWith('/v1/newsletters/articles?publisherId=pub_test');
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.items).toEqual([
        { id: 'a1', title: 'Titre', excerpt: 'Extrait', url: 'https://exemple.test/a' },
      ]);
    }
  });

  it('signale une lecture indisponible sans lever', async () => {
    mocks.goFetch.mockRejectedValue(new Error('API down'));
    const res = await listNewsletterArticlesAction();
    expect(res.success).toBe(false);
  });
});

describe('getNewsletterSenderAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'user_1' } } });
    mocks.getActiveWorkspace.mockResolvedValue({ publisherId: 'pub_test', name: 'Test' });
  });

  it("retourne l'adresse d'envoi fixe de la publication", async () => {
    mocks.goFetch.mockResolvedValue({
      localPart: 'p-1a2b3c4d',
      address: 'p-1a2b3c4d@send.qoe.fi',
    });
    const res = await getNewsletterSenderAction();
    expect(mocks.goFetch).toHaveBeenCalledWith('/v1/newsletters/sender?publisherId=pub_test');
    expect(res).toEqual({
      success: true,
      sender: { localPart: 'p-1a2b3c4d', address: 'p-1a2b3c4d@send.qoe.fi' },
    });
  });

  it('signale une lecture indisponible sans lever', async () => {
    mocks.goFetch.mockRejectedValue(new Error('API down'));
    const res = await getNewsletterSenderAction();
    expect(res.success).toBe(false);
    if (!res.success) expect(res.error).toContain('API down');
  });
});

describe('createNewsletterAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'user_1' } } });
    mocks.getActiveWorkspace.mockResolvedValue({ publisherId: 'pub_test', name: 'Test' });
  });

  it('transmet articleId au serveur', async () => {
    mocks.goFetch.mockResolvedValue({ id: 'n1', articleId: 'a1', subject: 'Titre' });
    await createNewsletterAction({
      subject: 'Titre',
      previewText: '',
      html: '<p>Texte</p>',
      articleId: 'a1',
    });
    expect(mocks.goFetch).toHaveBeenCalledWith(
      '/v1/newsletters',
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({ articleId: 'a1', publisherId: 'pub_test' }),
      })
    );
  });

  it('envoie articleId null pour un message libre', async () => {
    mocks.goFetch.mockResolvedValue({ id: 'n2', articleId: null, subject: 'Libre' });
    await createNewsletterAction({
      subject: 'Libre',
      previewText: '',
      html: '<p>Texte</p>',
      articleId: null,
    });
    expect(mocks.goFetch).toHaveBeenCalledWith(
      '/v1/newsletters',
      expect.objectContaining({
        body: expect.objectContaining({ articleId: null }),
      })
    );
  });
});
