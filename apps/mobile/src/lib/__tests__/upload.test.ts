import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import {
  toPublicImageUrl,
  resolveMediaCdnBase,
  resolveUploadUrl,
  uploadErrorMessage,
  extFromMime,
  uploadProfileImage,
  MAX_UPLOAD_BYTES,
  IMAGES_CDN,
  DEFAULT_PRODUCTION_UPLOAD_URL,
  DEFAULT_DEV_UPLOAD_URL,
} from '../upload';

const mocks = vi.hoisted(() => ({
  env: {
    supabaseUrl: 'https://test-project.supabase.co',
    supabaseAnonKey: 'anon-key-123',
  },
  production: false,
  getAccessToken: vi.fn<() => string | null>(),
  setAccessToken: vi.fn(),
  getSession: vi.fn(),
}));

vi.mock('../env', () => ({
  env: mocks.env,
  isProductionBuild: () => mocks.production,
}));

vi.mock('../session', () => ({
  getAccessToken: mocks.getAccessToken,
  setAccessToken: mocks.setAccessToken,
}));

vi.mock('../supabase', () => ({
  supabase: {
    auth: {
      getSession: mocks.getSession,
    },
  },
}));

describe('mobile upload & CDN utilities', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.env.supabaseUrl = 'https://test-project.supabase.co';
    mocks.production = false;
    mocks.getAccessToken.mockReturnValue('token-123');
    mocks.getSession.mockResolvedValue({ data: { session: null } });
  });

  describe('resolveMediaCdnBase', () => {
    const original = process.env.EXPO_PUBLIC_MEDIA_CDN_URL;

    afterEach(() => {
      if (original === undefined) delete process.env.EXPO_PUBLIC_MEDIA_CDN_URL;
      else process.env.EXPO_PUBLIC_MEDIA_CDN_URL = original;
    });

    it('uses the historical CDN without variable', () => {
      delete process.env.EXPO_PUBLIC_MEDIA_CDN_URL;
      expect(resolveMediaCdnBase()).toBe(IMAGES_CDN);
    });

    it('honours EXPO_PUBLIC_MEDIA_CDN_URL and trims trailing slashes', () => {
      process.env.EXPO_PUBLIC_MEDIA_CDN_URL = ' https://qoe.b-cdn.net// ';
      expect(resolveMediaCdnBase()).toBe('https://qoe.b-cdn.net');
    });
  });

  describe('resolveUploadUrl', () => {
    it('uses the dev core route by default outside production', () => {
      expect(resolveUploadUrl('')).toBe(DEFAULT_DEV_UPLOAD_URL);
    });

    it('uses the production core route in a release build', () => {
      mocks.production = true;
      expect(resolveUploadUrl('')).toBe(DEFAULT_PRODUCTION_UPLOAD_URL);
    });

    it('honours EXPO_PUBLIC_UPLOAD_URL and trims trailing slashes', () => {
      expect(resolveUploadUrl(' https://staging.qoe.fi/api/upload/ ')).toBe(
        'https://staging.qoe.fi/api/upload'
      );
    });

    it('rejects a non-HTTP scheme, credentials and HTTP in production', () => {
      expect(() => resolveUploadUrl('file:///api/upload')).toThrow('http(s)');
      expect(() => resolveUploadUrl('https://user:pass@qoe.fi/api/upload')).toThrow(
        'identifiants interdits'
      );
      expect(() => resolveUploadUrl('pas une url')).toThrow('URL absolue invalide');
      mocks.production = true;
      expect(() => resolveUploadUrl('http://lvh.me:15402/api/upload')).toThrow('HTTPS');
    });
  });

  describe('toPublicImageUrl', () => {
    it('rewrites supabase storage URL to CDN URL', () => {
      const input =
        'https://test-project.supabase.co/storage/v1/object/public/articles-media/avatars/u1/pic.jpg';
      const output = toPublicImageUrl(input);

      expect(output).toBe(
        `${IMAGES_CDN}/storage/v1/object/public/articles-media/avatars/u1/pic.jpg`
      );
    });

    it('returns original URL if not pointing to supabaseUrl', () => {
      const input = 'https://external-cdn.com/images/avatar.png';
      expect(toPublicImageUrl(input)).toBe(input);
    });

    it('is idempotent once the URL is already on the CDN', () => {
      const input = `${IMAGES_CDN}/storage/v1/object/public/articles-media/avatars/u1/pic.jpg`;
      expect(toPublicImageUrl(input)).toBe(input);
    });

    it('rewrites the origin only, never the storage path', () => {
      process.env.EXPO_PUBLIC_MEDIA_CDN_URL = 'https://media.example.test/';
      try {
        const input =
          'https://test-project.supabase.co/storage/v1/object/public/articles-media/avatars/u1/pic.jpg';
        expect(toPublicImageUrl(input)).toBe(
          'https://media.example.test/storage/v1/object/public/articles-media/avatars/u1/pic.jpg'
        );
      } finally {
        delete process.env.EXPO_PUBLIC_MEDIA_CDN_URL;
      }
    });

    it('returns original URL if supabaseUrl is empty', () => {
      mocks.env.supabaseUrl = '';
      const input = 'https://test-project.supabase.co/storage/v1/object/public/pic.jpg';
      expect(toPublicImageUrl(input)).toBe(input);
    });

    it('tolerates trailing slash in supabaseUrl', () => {
      mocks.env.supabaseUrl = 'https://test-project.supabase.co/';
      const input =
        'https://test-project.supabase.co/storage/v1/object/public/articles-media/a.webp';
      expect(toPublicImageUrl(input)).toBe(
        `${IMAGES_CDN}/storage/v1/object/public/articles-media/a.webp`
      );
    });
  });

  describe('extFromMime', () => {
    it('normalizes image/jpeg to jpg', () => {
      expect(extFromMime('image/jpeg')).toBe('jpg');
    });

    it('extracts common image extensions', () => {
      expect(extFromMime('image/png')).toBe('png');
      expect(extFromMime('image/webp')).toBe('webp');
      expect(extFromMime('image/gif')).toBe('gif');
    });

    it('falls back to jpg for null, undefined or empty string', () => {
      expect(extFromMime(null)).toBe('jpg');
      expect(extFromMime(undefined)).toBe('jpg');
      expect(extFromMime('')).toBe('jpg');
    });

    it('falls back to jpg for composed or non-image MIME types', () => {
      expect(extFromMime('image/svg+xml')).toBe('jpg');
      expect(extFromMime('application/octet-stream')).toBe('jpg');
      expect(extFromMime('text/html')).toBe('jpg');
    });
  });

  describe('uploadErrorMessage', () => {
    it('gives a clear message for each refusal family', () => {
      expect(uploadErrorMessage(401, 'Non autorisé')).toContain('Reconnectez-vous');
      expect(uploadErrorMessage(403, 'Téléversement refusé')).toContain('règles');
      expect(uploadErrorMessage(403, '')).toContain('modération');
      expect(uploadErrorMessage(400, 'Image rejetée par le filtre de sécurité')).toBe(
        'Image rejetée par le filtre de sécurité'
      );
      expect(uploadErrorMessage(413, '')).toContain('12 Mo');
      expect(uploadErrorMessage(429, '')).toContain('Réessayez');
    });

    it('hides server details for a 5xx or unknown failure', () => {
      expect(uploadErrorMessage(502, 'r2: bucket=secret key=AKIA')).not.toContain('AKIA');
      expect(uploadErrorMessage(500, null)).toContain('Réessayez plus tard');
    });
  });

  describe('uploadProfileImage', () => {
    const originalFetch = globalThis.fetch;

    function mockImageFetch(blob: Blob) {
      return vi.fn().mockResolvedValueOnce({
        blob: vi.fn().mockResolvedValue(blob),
      });
    }

    function mockUploadResponse(status: number, body: string) {
      return {
        ok: status >= 200 && status < 300,
        status,
        text: vi.fn().mockResolvedValue(body),
      };
    }

    beforeEach(() => {
      mocks.getAccessToken.mockReturnValue('token-123');
    });

    afterEach(() => {
      globalThis.fetch = originalFetch;
    });

    it('throws error when declared fileSize exceeds MAX_UPLOAD_BYTES', async () => {
      globalThis.fetch = vi.fn();
      await expect(
        uploadProfileImage(
          { uri: 'file:///local/photo.jpg', fileSize: MAX_UPLOAD_BYTES + 1 },
          'avatars'
        )
      ).rejects.toThrow('Image trop volumineuse. Taille maximale : 12 Mo.');
      expect(globalThis.fetch).not.toHaveBeenCalled();
    });

    it('throws error when fetched blob exceeds MAX_UPLOAD_BYTES', async () => {
      const bigBlob = { size: MAX_UPLOAD_BYTES + 500, type: 'image/jpeg' } as Blob;
      globalThis.fetch = mockImageFetch(bigBlob) as unknown as typeof fetch;

      await expect(
        uploadProfileImage({ uri: 'file:///local/large.jpg', fileSize: null }, 'banners')
      ).rejects.toThrow('Image trop volumineuse. Taille maximale : 12 Mo.');
    });

    it('refuses to send when there is no session token', async () => {
      mocks.getAccessToken.mockReturnValue(null);
      mocks.getSession.mockResolvedValue({ data: { session: null } });
      globalThis.fetch = vi.fn();

      await expect(
        uploadProfileImage(
          { uri: 'file:///local/a.png', mimeType: 'image/png', fileSize: 100 },
          'avatars'
        )
      ).rejects.toThrow('Connectez-vous pour envoyer une image.');
      expect(globalThis.fetch).not.toHaveBeenCalled();
    });

    it('uses the session token from Supabase when the in-memory token is empty', async () => {
      mocks.getAccessToken.mockReturnValue(null);
      mocks.getSession.mockResolvedValue({
        data: { session: { access_token: 'fresh-token' } },
      });
      globalThis.fetch = mockImageFetch(
        new Blob(['img'], { type: 'image/png' })
      ).mockResolvedValueOnce(
        mockUploadResponse(200, JSON.stringify({ url: 'https://cdn.example/u.webp' }))
      ) as unknown as typeof fetch;

      await expect(
        uploadProfileImage(
          { uri: 'file:///local/a.png', mimeType: 'image/png', fileSize: 100 },
          'avatars'
        )
      ).resolves.toBe('https://cdn.example/u.webp');
      expect(mocks.setAccessToken).toHaveBeenCalledWith('fresh-token');
    });

    it('posts the image to the moderated web upload route with Bearer auth', async () => {
      const cdnUrl = `${IMAGES_CDN}/storage/v1/object/public/articles-media/avatars/user/photo.webp`;
      globalThis.fetch = mockImageFetch(
        new Blob(['img'], { type: 'image/png' })
      ).mockResolvedValueOnce(
        mockUploadResponse(
          200,
          JSON.stringify({
            url: 'https://test-project.supabase.co/storage/v1/object/public/articles-media/avatars/user/photo.webp',
          })
        )
      ) as unknown as typeof fetch;

      const result = await uploadProfileImage(
        { uri: 'file:///local/avatar.png', mimeType: 'image/png', fileSize: 1024 * 50 },
        'avatars'
      );

      expect(result).toBe(cdnUrl);
      const calls = vi.mocked(globalThis.fetch).mock.calls;
      expect(calls).toHaveLength(2);
      const [uploadUrl, init] = calls[1] as [string, RequestInit];
      expect(uploadUrl).toBe(DEFAULT_DEV_UPLOAD_URL);
      expect(init.method).toBe('POST');
      expect(init.headers).toEqual({ Authorization: 'Bearer token-123' });
      expect(init.body).toBeInstanceOf(FormData);
      expect((init.body as FormData).get('folder')).toBe('avatars');
    });

    it('keeps the clear server moderation refusal message (400)', async () => {
      globalThis.fetch = mockImageFetch(
        new Blob(['img'], { type: 'image/png' })
      ).mockResolvedValueOnce(
        mockUploadResponse(
          400,
          JSON.stringify({ error: 'Image rejetée par le filtre de sécurité (sexual).' })
        )
      ) as unknown as typeof fetch;

      await expect(
        uploadProfileImage(
          { uri: 'file:///local/nsfw.png', mimeType: 'image/png', fileSize: 100 },
          'banners'
        )
      ).rejects.toThrow('Image rejetée par le filtre de sécurité (sexual).');
    });

    it('maps 401 to a re-login message and 500 to a generic message', async () => {
      const blobResponse = {
        blob: vi.fn().mockResolvedValue(new Blob(['img'], { type: 'image/png' })),
      };
      globalThis.fetch = vi
        .fn()
        .mockResolvedValueOnce(blobResponse)
        .mockResolvedValueOnce(mockUploadResponse(401, JSON.stringify({ error: 'Non autorisé' })))
        .mockResolvedValueOnce(blobResponse)
        .mockResolvedValueOnce(
          mockUploadResponse(500, '<html>Bad gateway</html>')
        ) as unknown as typeof fetch;

      await expect(
        uploadProfileImage({ uri: 'file:///local/a.png', mimeType: 'image/png' }, 'avatars')
      ).rejects.toThrow('Session expirée. Reconnectez-vous pour envoyer une image.');
      await expect(
        uploadProfileImage({ uri: 'file:///local/a.png', mimeType: 'image/png' }, 'avatars')
      ).rejects.toThrow("Le serveur n'a pas pu recevoir l'image. Réessayez plus tard.");
    });

    it('refuses a success response without a URL', async () => {
      globalThis.fetch = mockImageFetch(
        new Blob(['img'], { type: 'image/png' })
      ).mockResolvedValueOnce(
        mockUploadResponse(200, JSON.stringify({}))
      ) as unknown as typeof fetch;

      await expect(
        uploadProfileImage({ uri: 'file:///local/a.png', mimeType: 'image/png' }, 'avatars')
      ).rejects.toThrow("Le serveur n'a pas renvoyé d'image. Réessayez.");
    });

    it('maps a network failure to a readable message', async () => {
      globalThis.fetch = mockImageFetch(
        new Blob(['img'], { type: 'image/png' })
      ).mockRejectedValueOnce(new TypeError('Network request failed')) as unknown as typeof fetch;

      await expect(
        uploadProfileImage({ uri: 'file:///local/a.png', mimeType: 'image/png' }, 'avatars')
      ).rejects.toThrow('Impossible de joindre le serveur');
    });
  });
});
