import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QoeApiClient } from '../client';

const mockFetch = vi.fn();

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    headers: new Headers(headers),
    json: async () => body,
  };
}

describe('QoeApiClient — contrats payloads & réponses parité mobile/V5', () => {
  let client: QoeApiClient;

  beforeEach(() => {
    vi.stubGlobal('fetch', mockFetch);
    mockFetch.mockReset();
    client = new QoeApiClient({
      baseUrl: 'https://api.qoe.fi',
      getAuthToken: () => 'jwt-token-test',
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('getFeedArticles omet following si false/absent et envoie following=1 si true', async () => {
    mockFetch.mockResolvedValue(
      jsonResponse({ data: { items: [], nextCursor: '', hasMore: false } })
    );

    await client.getFeedArticles({ limit: 10 });
    expect(mockFetch.mock.calls[0]?.[0]).toBe('https://api.qoe.fi/v1/feed/articles?limit=10');

    await client.getFeedArticles({ limit: 10, following: false });
    expect(mockFetch.mock.calls[1]?.[0]).toBe('https://api.qoe.fi/v1/feed/articles?limit=10');

    await client.getFeedArticles({ limit: 10, cursor: '10', following: true });
    expect(mockFetch.mock.calls[2]?.[0]).toBe(
      'https://api.qoe.fi/v1/feed/articles?cursor=10&limit=10&following=1'
    );
  });

  it('compileBook renvoie le binaire EPUB, le content-type et le nom de fichier', async () => {
    const epubBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04]).buffer;
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: new Headers({
        'Content-Type': 'application/epub+zip',
        'Content-Disposition': 'attachment; filename="mon-essai.epub"',
      }),
      arrayBuffer: async () => epubBytes,
    });

    const res = await client.compileBook({
      title: 'Mon essai',
      author: 'Alice',
      articleIds: ['a1', 'a2'],
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.contentType).toBe('application/epub+zip');
      expect(res.data.filename).toBe('mon-essai.epub');
      expect(new Uint8Array(res.data.data)).toEqual(new Uint8Array([0x50, 0x4b, 0x03, 0x04]));
    }
    const [url, init] = mockFetch.mock.calls[0]!;
    expect(url).toBe('https://api.qoe.fi/v1/creator/books/compile');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer jwt-token-test');
    expect(JSON.parse(init.body)).toEqual({
      title: 'Mon essai',
      author: 'Alice',
      articleIds: ['a1', 'a2'],
    });
  });

  it('compileBook remonte proprement une erreur JSON Go (400/403)', async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ error: '80 articles maximum par livre', code: 'PAYLOAD_TOO_LARGE' }, 400, {
        'X-Request-Id': 'req-42',
      })
    );

    const res = await client.compileBook({ title: 'Trop gros', articleIds: ['a1'] });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(400);
      expect(res.error).toBe('80 articles maximum par livre');
      expect(res.code).toBe('PAYLOAD_TOO_LARGE');
      expect(res.requestId).toBe('req-42');
    }
  });

  it('respondCollaboration envoie un booléen showOnPublicProfile explicite', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ data: { success: true } }));

    const res = await client.respondCollaboration('req-1', { accept: true });
    expect(res.ok).toBe(true);
    const [, init] = mockFetch.mock.calls[0]!;
    expect(JSON.parse(init.body)).toEqual({ accept: true, showOnPublicProfile: false });
  });

  it('updateMySubscription ne sérialise que les champs fournis', async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ data: { success: true, receiveArticles: false, isActive: true } })
    );

    const res = await client.updateMySubscription('sub-1', { receiveArticles: false });
    expect(res.ok).toBe(true);
    const [, init] = mockFetch.mock.calls[0]!;
    expect(JSON.parse(init.body)).toEqual({ receiveArticles: false });
  });

  it('submitSubscriberImport aligne publisherId dans le chemin et dans le corps', async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        data: {
          id: 'batch-1',
          publisherId: 'pub-9',
          status: 'submitted',
          source: 'ghost',
          fileVersion: 1,
          rowCount: 1,
          stats: {
            received: 1,
            valid: 1,
            invalid: 0,
            duplicates: 0,
            suppressed: 0,
            alreadySubscribed: 0,
            pendingConfirmation: 0,
            excluded: 0,
            truncated: false,
          },
          createdAt: '2026-12-25T10:00:00Z',
          updatedAt: '2026-12-25T10:00:00Z',
        },
      })
    );

    const res = await client.submitSubscriberImport('pub-9', {
      source: 'ghost',
      declarations: {
        noPurchased: true,
        noScraped: true,
        noUnsubscribed: true,
        suppressionListIdentified: true,
        consentPurpose: 'Envoi de ma newsletter',
      },
      content: 'email\nlecteur@example.com\n',
    });

    expect(res.ok).toBe(true);
    const [url, init] = mockFetch.mock.calls[0]!;
    expect(url).toBe('https://api.qoe.fi/v1/import/publishers/pub-9/subscribers');
    expect(JSON.parse(init.body).publisherId).toBe('pub-9');
  });

  it('listAllEbookNotes ignore un filtre q vide ou constitué uniquement d’espaces', async () => {
    mockFetch.mockResolvedValue(jsonResponse({ data: { items: [], total: 0, truncated: false } }));

    await client.listAllEbookNotes({ q: '   ' });
    expect(mockFetch.mock.calls[0]?.[0]).toBe('https://api.qoe.fi/v1/me/ebook-notes');

    await client.listAllEbookNotes({ q: ' Marc Aurèle ' });
    expect(mockFetch.mock.calls[1]?.[0]).toBe(
      'https://api.qoe.fi/v1/me/ebook-notes?q=Marc+Aur%C3%A8le'
    );
  });

  it('supporte startAt sur les endpoints analytics créateur', async () => {
    mockFetch.mockResolvedValue(jsonResponse({ data: {} }));

    await client.getCreatorAnalytics('p1', { startAt: 1700000000000 });
    expect(mockFetch.mock.calls[0]?.[0]).toBe(
      'https://api.qoe.fi/v1/analytics/creator?publisherId=p1&startAt=1700000000000'
    );

    await client.getArticleReadingSessions('a1', { startAt: 1700000000000 });
    expect(mockFetch.mock.calls[1]?.[0]).toBe(
      'https://api.qoe.fi/v1/analytics/reading-sessions?articleId=a1&startAt=1700000000000'
    );

    await client.getAnalyticsProvenance('p1', { startAt: 1700000000000 });
    expect(mockFetch.mock.calls[2]?.[0]).toBe(
      'https://api.qoe.fi/v1/analytics/provenance?publisherId=p1&startAt=1700000000000'
    );
  });
});
