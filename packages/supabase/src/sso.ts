// =====================================================================
// 🔐 @qoe/supabase — SSO stateless JWT helpers (Web Crypto)
// =====================================================================
// Signature / vérification de JWT HS256 sans dépendance externe, via Web
// Crypto API (fonctionne côté navigateur ET côté serveur Node 20+).
// Utilisé pour le flux SSO (sync de session entre apps) et les tokens
// éphémères signés par le serveur.
// ⚠️ Côté mobile, l'auth passe par @supabase/supabase-js (SecureStore) —
//    ces helpers restent du côté web/SSR.
// =====================================================================

const encoder = new TextEncoder();

/** Émetteur et audience internes des jetons SSO Qoe (jamais choisis par l'appelant). */
export const SSO_ISSUER = 'qoe-sso';
export const SSO_AUDIENCE = 'qoe-apps';

const MIN_SECRET_LENGTH = 32;

/**
 * Une URL de redirection SSO peut contenir `sso_token` : elle ne doit être ni
 * mise en cache par un intermédiaire, ni transmise en Referer au site suivant.
 */
export function applySsoRedirectHeaders(headers: Headers): void {
  headers.set('Cache-Control', 'no-store');
  headers.set('Referrer-Policy', 'no-referrer');
}

/**
 * Compare le `state` de la query au cookie posé avant le départ vers le
 * fournisseur SSO. Une comparaison constante évite de fuiter le préfixe
 * correct par le temps de réponse.
 */
export function ssoStateMatches(actual: string | null, expected: string | null): boolean {
  if (!actual || !expected || actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) {
    diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Un secret vide rendrait les JWT forgeables par n'importe qui : on refuse
 * explicitement plutôt que de signer avec une clé vide (HMAC l'accepte).
 */
function assertSecret(secret: string): void {
  if (!secret || secret.trim() === '') {
    throw new Error('SSO: secret JWT manquant');
  }
  if (secret.length < MIN_SECRET_LENGTH) {
    throw new Error('SSO: secret JWT trop court (32 caractères minimum)');
  }
}

function arrayBufferToBase64Url(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToArrayBuffer(base64Url: string): ArrayBuffer {
  const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Signs a payload stateless JWT with HS256 signature using Web Crypto API.
 */
export async function signJWT(
  payload: Record<string, unknown>,
  secret: string,
  expiresInSeconds: number = 30
): Promise<string> {
  assertSecret(secret);
  const header = { alg: 'HS256', typ: 'JWT' };
  const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
  // iss/aud sont imposés APRÈS l'étalement : un appelant ne peut pas les
  // falsifier pour faire accepter un jeton par une autre application.
  const fullPayload = { ...payload, iss: SSO_ISSUER, aud: SSO_AUDIENCE, exp };

  const encodedHeader = arrayBufferToBase64Url(encoder.encode(JSON.stringify(header)));
  const encodedPayload = arrayBufferToBase64Url(encoder.encode(JSON.stringify(fullPayload)));

  const tokenData = `${encodedHeader}.${encodedPayload}`;

  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signatureBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(tokenData));

  const encodedSignature = arrayBufferToBase64Url(signatureBuffer);
  return `${tokenData}.${encodedSignature}`;
}

/**
 * Verifies a token signature and checks its expiration.
 */
export async function verifyJWT(
  token: string,
  secret: string
): Promise<Record<string, unknown> | null> {
  // Hors du try : un secret manquant est une erreur de configuration, pas un
  // jeton invalide — la masquer en `null` ferait passer une app mal configurée
  // pour une simple session expirée.
  assertSecret(secret);

  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    const [encodedHeader, encodedPayload, encodedSignature] = parts;
    const tokenData = `${encodedHeader}.${encodedPayload}`;

    // L'algorithme est fixé HS256 : un en-tête `none` ou RS256 ne doit jamais
    // être interprété par un consommateur qui ferait confiance au header.
    const header = JSON.parse(
      new TextDecoder().decode(base64UrlToArrayBuffer(encodedHeader))
    ) as Record<string, unknown>;
    if (header.alg !== 'HS256' || (header.typ !== undefined && header.typ !== 'JWT')) {
      return null;
    }

    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const signatureBuffer = base64UrlToArrayBuffer(encodedSignature);
    const isValid = await crypto.subtle.verify(
      'HMAC',
      key,
      signatureBuffer,
      encoder.encode(tokenData)
    );

    if (!isValid) return null;

    const payload = JSON.parse(
      new TextDecoder().decode(base64UrlToArrayBuffer(encodedPayload))
    ) as Record<string, unknown>;
    // Un JWT sans `exp` numérique serait valable éternellement : refus.
    if (typeof payload.exp !== 'number') return null;
    const now = Math.floor(Date.now() / 1000);
    if (now > payload.exp) {
      return null;
    }
    if (payload.iss !== SSO_ISSUER || !audienceContains(payload.aud, SSO_AUDIENCE)) {
      return null;
    }

    return payload;
  } catch {
    // Jamais de jeton ni de payload dans les logs : un attaquant peut envoyer
    // un JWT malformé dont le contenu finirait sinon dans la console serveur.
    return null;
  }
}

function audienceContains(raw: unknown, wanted: string): boolean {
  if (typeof raw === 'string') return raw === wanted;
  if (Array.isArray(raw)) return raw.some((entry) => entry === wanted);
  return false;
}
