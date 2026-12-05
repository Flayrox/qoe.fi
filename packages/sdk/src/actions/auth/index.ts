'use server';

// =====================================================================
// 🔐 actions/auth — Server Actions d'authentification (web uniquement)
// =====================================================================
// ⚠️ Fichier serveur : importe @qoe/supabase/server (cookies SSR). Il N'EST
//    PAS exposé via @qoe/sdk/mobile — sur mobile, l'auth passe par le
//    client Supabase natif (AsyncStorage, cf. apps/mobile/src/lib/supabase.ts)
//    et le JWT est envoyé en header `Authorization: Bearer` par le QoeApiClient.
//
// - getCurrentUserAction : résout l'utilisateur connecté (session Supabase)
//   puis charge son profil enrichi depuis la DB (rôle, onboarding,
//   publication associée). Retourne `null` si non connecté.
// - logoutAction : invalide la session Supabase côté serveur (cookie).
// =====================================================================

import { createClient } from '@qoe/supabase/server';
import { fetchMeWithSync } from '../utils/go-client';

// Contrat GET /v1/me (module users Go) — profil lecteur complet.
export interface MeProfileDTO {
  id: string;
  email: string;
  name: string | null;
  username: string | null;
  logoUrl: string | null;
  role: string;
  pronouns?: string | null;
  hasCompletedOnboarding: boolean;
  followsCount: number;
  mutedWordsCount: number;
  readingLanguages?: string[];
  createdAt: string;
}

export async function getCurrentUserAction() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  // Go-only (backend-of-record) : GET /v1/me avec sync auto si 404.
  const profile = await fetchMeWithSync<MeProfileDTO>();
  return {
    id: profile.id,
    email: profile.email,
    name: profile.name,
    role: profile.role,
    logoUrl: profile.logoUrl,
    hasCompletedOnboarding: profile.hasCompletedOnboarding,
    publisher: null,
  };
}

export async function logoutAction() {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut();
  // Un `signOut` qui échoue laissait le cookie en place tout en annonçant un
  // succès : l'utilisateur croyait être déconnecté et la session restait
  // valide. On remonte l'échec pour que l'interface propose de réessayer.
  if (error) {
    throw new Error(`Déconnexion impossible : ${error.message}`);
  }
  return { success: true };
}
