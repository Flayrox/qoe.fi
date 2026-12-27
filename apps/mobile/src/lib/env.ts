// =====================================================================
// 🔐 ENV mobile — variables publiques EXPO_PUBLIC_ (inlinées par Expo CLI)
// =====================================================================
// Sources : apps/mobile/.env (développement) — valeurs publiques par nature
// (clé anon Supabase, mêmes valeurs que NEXT_PUBLIC_ côté web).
// Les URLs sont validées : HTTPS obligatoire en build de production, aucune
// identité dans l'URL, aucun schéma exotique.
// =====================================================================

export const env = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '',
  collabUrl: process.env.EXPO_PUBLIC_COLLAB_URL?.trim() || '',
};

/** Vrai dans un bundle release (Expo définit `__DEV__=false`). */
export function isProductionBuild(): boolean {
  const dev = (globalThis as { __DEV__?: boolean }).__DEV__;
  if (typeof dev === 'boolean') return !dev;
  return process.env.NODE_ENV === 'production';
}

function parseHttpUrl(raw: string, label: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`${label}: URL absolue invalide`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error(`${label}: seuls http(s) sont autorisés`);
  }
  if (url.username || url.password) {
    throw new Error(`${label}: identifiants interdits dans l'URL`);
  }
  if (!url.hostname) {
    throw new Error(`${label}: hôte manquant`);
  }
  if (url.search || url.hash) {
    throw new Error(`${label}: query/fragment interdits`);
  }
  return url;
}

/**
 * Valide l'URL Supabase utilisée par le client mobile.
 * Production : HTTPS strict. Développement : HTTP local ou LAN toléré.
 */
export function assertSecureSupabaseUrl(raw: string): string {
  const value = raw.trim();
  if (!value) {
    throw new Error('EXPO_PUBLIC_SUPABASE_URL manquant');
  }
  const url = parseHttpUrl(value, 'EXPO_PUBLIC_SUPABASE_URL');
  if (isProductionBuild() && url.protocol !== 'https:') {
    throw new Error('EXPO_PUBLIC_SUPABASE_URL doit être en HTTPS en production');
  }
  return url.toString().replace(/\/+$/, '');
}
