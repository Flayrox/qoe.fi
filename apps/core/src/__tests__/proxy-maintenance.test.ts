import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

vi.mock('@qoe/supabase/middleware', () => ({
  updateSession: vi.fn().mockResolvedValue({
    supabaseResponse: new NextResponse(null, { headers: new Headers() }),
    user: null,
  }),
}));

import { proxy } from '../proxy';

const ORIGINAL_ENV = process.env.QOE_MAINTENANCE_MODE;

beforeEach(() => {
  delete process.env.QOE_MAINTENANCE_MODE;
});

afterEach(() => {
  if (ORIGINAL_ENV === undefined) delete process.env.QOE_MAINTENANCE_MODE;
  else process.env.QOE_MAINTENANCE_MODE = ORIGINAL_ENV;
});

describe('apps/core proxy - maintenance', () => {
  it('renvoie /maintenance en 503 quand le mode maintenance est actif', async () => {
    process.env.QOE_MAINTENANCE_MODE = '1';
    const req = new NextRequest('https://qoe.fi/home');
    const res = await proxy(req);
    expect(res.status).toBe(503);
    expect(res.headers.get('retry-after')).toBe('3600');
    expect(res.headers.get('x-middleware-rewrite')).toContain('/maintenance');
  });

  it('laisse passer /statut, /legal, /api et les assets', async () => {
    process.env.QOE_MAINTENANCE_MODE = '1';
    for (const path of ['/statut', '/legal/terms', '/support', '/quoi-de-neuf', '/api/healthz']) {
      const res = await proxy(new NextRequest(`https://qoe.fi${path}`));
      expect(res.status).not.toBe(503);
    }
  });

  it('laisse le lecteur inchangé hors maintenance', async () => {
    const res = await proxy(new NextRequest('https://qoe.fi/home'));
    expect(res.status).not.toBe(503);
  });
});
