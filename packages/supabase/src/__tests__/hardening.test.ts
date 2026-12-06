// =====================================================================
// 🧪 @qoe/supabase — durcissement (L05)
// =====================================================================
// Défauts constatés : `endsWith('qoe.fi')` acceptait `evilqoe.fi`, un
// `Domain=` était posé sur des IP, un JWT sans `exp` restait valide, et un
// message quelconque du canal inter-onglets déclenchait la logique d'auth.
// =====================================================================

import { describe, expect, it } from 'vitest';
import { getCookieDomain, isIpLiteral } from '../cookie-config';
import { applySsoRedirectHeaders, signJWT, ssoStateMatches, verifyJWT } from '../sso';
import { isAuthBroadcastMessage } from '../broadcast';

describe('L05 — domaine de cookie', () => {
  it('partage le cookie sur les sous-domaines contrôlés', () => {
    expect(getCookieDomain('qoe.fi')).toBe('.qoe.fi');
    expect(getCookieDomain('studio.qoe.fi')).toBe('.qoe.fi');
    expect(getCookieDomain('qoe.test')).toBe('.qoe.test');
    expect(getCookieDomain('studio.qoe.test')).toBe('.qoe.test');
    expect(getCookieDomain('lvh.me')).toBe('.lvh.me');
  });

  it('ne confond pas un suffixe trompeur avec le domaine contrôlé', () => {
    expect(getCookieDomain('evilqoe.fi')).toBe('.evilqoe.fi');
    expect(getCookieDomain('evilqoe.test')).toBe('.evilqoe.test');
    expect(getCookieDomain('notlvh.me')).toBe('.notlvh.me');
  });

  it('ne pose jamais de cookie sur localhost, une IP ou un hôte simple', () => {
    expect(getCookieDomain('localhost')).toBeUndefined();
    expect(getCookieDomain('127.0.0.1')).toBeUndefined();
    expect(getCookieDomain('192.168.1.10')).toBeUndefined();
    expect(getCookieDomain('::1')).toBeUndefined();
    expect(getCookieDomain('[::1]')).toBeUndefined();
    expect(getCookieDomain('redis')).toBeUndefined();
  });

  it('ignore le port et la casse', () => {
    expect(getCookieDomain('Studio.QOE.FI:15404')).toBe('.qoe.fi');
  });

  it('reconnaît les IP littérales', () => {
    expect(isIpLiteral('10.0.0.1')).toBe(true);
    expect(isIpLiteral('[2001:db8::1]')).toBe(true);
    expect(isIpLiteral('qoe.fi')).toBe(false);
  });
});

describe('L05 — JWT SSO', () => {
  it('interdit le cache et le Referer sur une redirection porteuse de jeton', () => {
    const headers = new Headers();
    applySsoRedirectHeaders(headers);
    expect(headers.get('Cache-Control')).toBe('no-store');
    expect(headers.get('Referrer-Policy')).toBe('no-referrer');
  });

  it('lie le state SSO au cookie du navigateur', () => {
    expect(ssoStateMatches('abc', 'abc')).toBe(true);
    expect(ssoStateMatches('abc', 'abd')).toBe(false);
    expect(ssoStateMatches(null, 'abc')).toBe(false);
    expect(ssoStateMatches('abc', null)).toBe(false);
    expect(ssoStateMatches('abcd', 'abc')).toBe(false);
  });

  const secret = 'un-secret-de-test-suffisamment-long';

  const encoder = new TextEncoder();
  function encodeBase64Url(value: string): string {
    return btoa(value).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  async function signRaw(
    payload: Record<string, unknown>,
    signingSecret: string,
    header: Record<string, unknown> = { alg: 'HS256', typ: 'JWT' }
  ): Promise<string> {
    const encodedHeader = encodeBase64Url(JSON.stringify(header));
    const encodedPayload = encodeBase64Url(JSON.stringify(payload));
    const data = `${encodedHeader}.${encodedPayload}`;
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(signingSecret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(data));
    const bytes = new Uint8Array(signature);
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return `${data}.${encodeBase64Url(binary)}`;
  }

  it('signe et vérifie un jeton', async () => {
    const token = await signJWT({ sub: 'u1' }, secret, 30);
    const payload = await verifyJWT(token, secret);
    expect(payload?.sub).toBe('u1');
    expect(typeof payload?.exp).toBe('number');
    expect(payload?.iss).toBe('qoe-sso');
    expect(payload?.aud).toBe('qoe-apps');
  });

  it('refuse un jeton expiré', async () => {
    const token = await signJWT({ sub: 'u1' }, secret, -10);
    expect(await verifyJWT(token, secret)).toBeNull();
  });

  it('refuse une signature falsifiée', async () => {
    const token = await signJWT({ sub: 'u1' }, secret, 30);
    const [header, payload] = token.split('.');
    expect(await verifyJWT(`${header}.${payload}.AAAA`, secret)).toBeNull();
    expect(await verifyJWT(token, 'un-autre-secret-de-test-suffisamment-long')).toBeNull();
  });

  it('refuse de signer ou vérifier sans secret (jeton forgeable)', async () => {
    await expect(signJWT({ sub: 'u1' }, '', 30)).rejects.toThrow(/secret JWT manquant/);
    await expect(verifyJWT('a.b.c', '')).rejects.toThrow(/secret JWT manquant/);
    await expect(signJWT({ sub: 'u1' }, 'trop-court', 30)).rejects.toThrow(/trop court/);
  });

  it('refuse un émetteur ou une audience étrangers', async () => {
    const exp = Math.floor(Date.now() / 1000) + 30;
    for (const payload of [
      { sub: 'u1', iss: 'qoe-sso', aud: 'autre-app', exp },
      { sub: 'u1', iss: 'un-autre-ssO', aud: 'qoe-apps', exp },
      { sub: 'u1', aud: 'qoe-apps', exp },
    ]) {
      expect(await verifyJWT(await signRaw(payload, secret), secret)).toBeNull();
    }
    expect(
      await verifyJWT(
        await signRaw({ sub: 'u1', iss: 'qoe-sso', aud: 'qoe-apps', exp }, secret),
        secret
      )
    ).not.toBeNull();
  });

  it('refuse un en-tête alg=none même avec une signature non vide', async () => {
    const exp = Math.floor(Date.now() / 1000) + 30;
    const token = await signRaw({ sub: 'u1', iss: 'qoe-sso', aud: 'qoe-apps', exp }, secret, {
      alg: 'none',
      typ: 'JWT',
    });
    expect(await verifyJWT(token, secret)).toBeNull();
  });
});

describe('L05 — messages inter-onglets', () => {
  it("n'accepte que les événements d'auth connus", () => {
    expect(isAuthBroadcastMessage({ event: 'SIGNED_IN', timestamp: 1 })).toBe(true);
    expect(isAuthBroadcastMessage({ event: 'SIGNED_OUT', timestamp: 1 })).toBe(true);
    expect(isAuthBroadcastMessage({ event: 'HACK', timestamp: 1 })).toBe(false);
    expect(isAuthBroadcastMessage({ event: 'SIGNED_IN' })).toBe(false);
    expect(isAuthBroadcastMessage(null)).toBe(false);
    expect(isAuthBroadcastMessage('SIGNED_IN')).toBe(false);
  });
});
