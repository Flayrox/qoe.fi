// =====================================================================
// 🖼️ Upload d'images (mobile) — avatar & bannière de profil
// =====================================================================
// Passe par la route d'upload modérée du site core (`/api/upload`), la même
// que les sites web : authentification Bearer Supabase, preflight Go, magie
// bytes + modération + ré-encodage Sharp côté serveur. Plus aucun envoi
// direct au stockage depuis le mobile.
// =====================================================================

import { env, isProductionBuild } from './env';
import { getAccessToken, setAccessToken } from './session';
import { supabase } from './supabase';

/** Fallback historique (self-hosted Caddy → CDN qoe.fi). */
export const IMAGES_CDN = 'https://cdn.qoe.fi';

/**
 * Origine publique des médias, lue à l'appel : changer de CDN (Bunny,
 * Cloudflare, R2, imgproxy) se fait par variable d'environnement, sans
 * toucher au code ni au chemin storage.
 */
export function resolveMediaCdnBase(
  configured: string | undefined = process.env.EXPO_PUBLIC_MEDIA_CDN_URL
): string {
  const value = (configured ?? '').trim();
  return (value || IMAGES_CDN).replace(/\/+$/, '');
}

/** 12 Mo — même limite que le web (media-engine MAX_UPLOAD_BYTES). */
export const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;

/** Délai maximal d'un envoi (ms) : un réseau figé ne bloque pas l'écran. */
export const UPLOAD_TIMEOUT_MS = 60_000;

export const DEFAULT_PRODUCTION_UPLOAD_URL = 'https://qoe.fi/api/upload';
export const DEFAULT_DEV_UPLOAD_URL = 'http://lvh.me:15402/api/upload';

export type ProfileImageKind = 'avatars' | 'banners';
export type ImageUploadFolder = 'avatars' | 'banners' | 'articles' | 'thoughts' | 'messages';

export interface PickedImage {
  uri: string;
  mimeType?: string | null;
  fileSize?: number | null;
  width?: number | null;
  height?: number | null;
}

/**
 * Endpoint d'upload modéré (route `/api/upload` du site core).
 * Surcharge possible par `EXPO_PUBLIC_UPLOAD_URL` (staging, appareil Android
 * ou instance auto-hébergée). Défaut : site core en prod, Next.js local en dev.
 */
export function resolveUploadUrl(
  configured: string | undefined = process.env.EXPO_PUBLIC_UPLOAD_URL
): string {
  const raw = (configured ?? '').trim();
  if (raw) {
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      throw new Error('EXPO_PUBLIC_UPLOAD_URL: URL absolue invalide');
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      throw new Error('EXPO_PUBLIC_UPLOAD_URL: seuls http(s) sont autorisés');
    }
    if (url.username || url.password) {
      throw new Error("EXPO_PUBLIC_UPLOAD_URL: identifiants interdits dans l'URL");
    }
    if (isProductionBuild() && url.protocol !== 'https:') {
      throw new Error('EXPO_PUBLIC_UPLOAD_URL doit être en HTTPS en production');
    }
    return raw.replace(/\/+$/, '');
  }
  return isProductionBuild() ? DEFAULT_PRODUCTION_UPLOAD_URL : DEFAULT_DEV_UPLOAD_URL;
}

/**
 * Réécrit l'URL publique Supabase vers le CDN public (parité
 * toPublicImageUrl du web, adapté aux variables EXPO_PUBLIC_).
 */
export function toPublicImageUrl(publicUrl: string): string {
  const base = (env.supabaseUrl || '').replace(/\/+$/, '');
  // Remplacement d'origine uniquement : une URL déjà servie par un CDN
  // (actuel ou historique) ou un hôte étranger n'est jamais réécrite.
  if (base && publicUrl.startsWith(`${base}/`)) {
    return publicUrl.replace(base, resolveMediaCdnBase());
  }
  return publicUrl;
}

/** Extensions autorisées dans les noms de fichiers envoyés. */
const ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif']);

export function extFromMime(mimeType: string | null | undefined): string {
  const ext = (mimeType ?? '').split('/')[1]?.split('+')[0]?.toLowerCase() ?? '';
  if (ext === 'jpeg') return 'jpg';
  // Mime inconnu ou composé (svg+xml, octet-stream…) → jpg sûr par défaut.
  if (!ALLOWED_EXTENSIONS.has(ext)) return 'jpg';
  return ext;
}

/**
 * Traduit le statut HTTP de la route d'upload en message compréhensible.
 * Les refus métier (4xx) gardent le motif français du serveur ; les pannes
 * internes ne montrent jamais de détail technique.
 */
export function uploadErrorMessage(status: number, serverError?: string | null): string {
  const detail = (serverError ?? '').trim();
  if (status === 401) {
    return 'Session expirée. Reconnectez-vous pour envoyer une image.';
  }
  if (status === 403) {
    if (!detail || detail === 'Non autorisé') return 'Image refusée par la modération.';
    if (detail === 'Téléversement refusé') {
      return 'Image refusée. Elle ne respecte pas les règles de la plateforme.';
    }
    return detail;
  }
  if (status === 413) {
    return detail || 'Image trop volumineuse. Taille maximale : 12 Mo.';
  }
  if (status === 429) {
    return detail || "Trop d'envois. Réessayez plus tard.";
  }
  if (status >= 400 && status < 500) {
    return detail || "L'image a été refusée.";
  }
  return "Le serveur n'a pas pu recevoir l'image. Réessayez plus tard.";
}

async function resolveAccessToken(): Promise<string | null> {
  const current = getAccessToken();
  if (current) return current;
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token ?? null;
    if (token) setAccessToken(token);
    return token;
  } catch {
    return null;
  }
}

function isWebRuntime(): boolean {
  const g = globalThis as { document?: unknown; window?: unknown };
  return g.document !== undefined && g.window !== undefined;
}

/**
 * Envoie l'image choisie à la route modérée `/api/upload` (champ `file` +
 * `folder`) et retourne l'URL publique (CDN) renvoyée par le serveur.
 */
export async function uploadProfileImage(
  image: PickedImage,
  folder: ProfileImageKind
): Promise<string> {
  return uploadImage(image, folder);
}

/**
 * Envoie une image vers un dossier autorisé de la route modérée
 * (`/api/upload` : avatars, bannières, articles, pensées). Même validation
 * et même modération que le web ; aucun envoi direct au stockage.
 */
export async function uploadImage(image: PickedImage, folder: ImageUploadFolder): Promise<string> {
  if (image.fileSize && image.fileSize > MAX_UPLOAD_BYTES) {
    throw new Error('Image trop volumineuse. Taille maximale : 12 Mo.');
  }

  const token = await resolveAccessToken();
  if (!token) {
    throw new Error('Connectez-vous pour envoyer une image.');
  }

  let blob: Blob;
  try {
    const response = await fetch(image.uri);
    blob = await response.blob();
  } catch {
    throw new Error("Impossible de lire l'image choisie. Réessayez avec une autre image.");
  }
  if (blob.size > MAX_UPLOAD_BYTES) {
    throw new Error('Image trop volumineuse. Taille maximale : 12 Mo.');
  }

  const mimeType = image.mimeType || blob.type || 'image/jpeg';
  const filename = `image.${extFromMime(mimeType)}`;
  const form = new FormData();
  form.append('folder', folder);
  if (isWebRuntime()) {
    form.append('file', blob, filename);
  } else {
    // React Native sérialise un fichier via { uri, name, type } (Flux natif).
    form.append('file', { uri: image.uri, name: filename, type: mimeType } as unknown as Blob);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPLOAD_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(resolveUploadUrl(), {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
      signal: controller.signal,
    });
  } catch (error) {
    if ((error as { name?: string } | null)?.name === 'AbortError') {
      throw new Error("L'envoi de l'image a pris trop de temps. Réessayez.");
    }
    throw new Error(
      "Impossible de joindre le serveur pour envoyer l'image. Vérifiez votre connexion."
    );
  } finally {
    clearTimeout(timer);
  }

  const raw = await res.text();
  let payload: { url?: unknown; error?: unknown } = {};
  try {
    payload = JSON.parse(raw) as { url?: unknown; error?: unknown };
  } catch {
    payload = {};
  }
  const serverError = typeof payload.error === 'string' ? payload.error : null;
  if (!res.ok) {
    throw new Error(uploadErrorMessage(res.status, serverError));
  }
  const url = typeof payload.url === 'string' ? payload.url.trim() : '';
  if (!url) {
    throw new Error("Le serveur n'a pas renvoyé d'image. Réessayez.");
  }
  return toPublicImageUrl(url);
}
