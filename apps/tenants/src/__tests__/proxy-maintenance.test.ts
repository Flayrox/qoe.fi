import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { proxy } from '../proxy';

vi.mock('@qoe/supabase/middleware', () => ({
  updateSession: vi.fn().mockResolvedValue({
    supabaseResponse: new NextResponse(null, { headers: new Headers() }),
    user: null,
  }),
}));

const ORIGINAL_ENV = process.env.QOE_MAINTENANCE_MODE;

beforeEach(() => {
  delete process.env.QOE_MAINTENANCE_MODE;
});

afterEach(() => {
  if (ORIGINAL_ENV === undefined) delete process.env.QOE_MAINTENANCE_MODE;
  else process.env.QOE_MAINTENANCE_MODE = ORIGINAL_ENV;
});

describe('apps/tenants proxy - maintenance', () => {
  it('renvoie la page /maintenance en 503 quand le mode maintenance est actif', async () => {
    process.env.QOE_MAINTENANCE_MODE = '1';
    const req = new NextRequest('https://nomdutenant.qoe.fi/article', {
      headers: { host: 'nomdutenant.qoe.fi' },
    });
    const res = await proxy(req);
    expect(res.status).toBe(503);
    expect(res.headers.get('retry-after')).toBe('3600');
    expect(res.headers.get('x-middleware-rewrite')).toContain('/maintenance');
  });

  it('laisse passer les pages utiles et les assets pendant la maintenance', async () => {
    process.env.QOE_MAINTENANCE_MODE = 'true';
    for (const path of ['/statut', '/maintenance', '/legal/terms', '/support', '/icon.svg']) {
      const req = new NextRequest(`https://nomdutenant.qoe.fi${path}`, {
        headers: { host: 'nomdutenant.qoe.fi' },
      });
      const res = await proxy(req);
      expect(res.status).not.toBe(503);
    }
  });

  it('reste inchangé hors maintenance', async () => {
    const req = new NextRequest('https://nomdutenant.qoe.fi/thought/wdbuwdw', {
      headers: { host: 'nomdutenant.qoe.fi' },
    });
    const res = await proxy(req);
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://qoe.fi/thought/wdbuwdw');
  });
});
