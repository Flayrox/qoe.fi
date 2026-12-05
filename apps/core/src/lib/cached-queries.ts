import { cache } from 'react';
import { goFetch } from '@qoe/sdk/actions/utils/go-client';
import type { ReaderProfileData } from '@qoe/sdk';
import { fetchMeProfile } from './me';

/** GET /v1/me — alias de la shape canonique `ReaderProfileData`. */
export type MeProfile = ReaderProfileData;

export const getRequestDbUser = cache(async (id: string) => {
  // Le paramètre est la clé de cache() : sans lui, deux utilisateurs d'une
  // même requête partageraient l'entrée. Le JWT reste la source d'identité.
  if (!id) throw new Error('getRequestDbUser: id requis pour la clé de cache');
  // Go (backend-of-record, requis en Phase 3) : GET /v1/me (le JWT identifie
  // l'utilisateur — le paramètre id reste pour la signature cache()).
  // L'auto-réparation d'un 404 (ligne User absente) est centralisée dans
  // fetchMeProfile (src/lib/me.ts) pour ne dépendre d'aucune copie locale.
  const profile = await fetchMeProfile();
  return {
    id: profile.id,
    name: profile.name,
    email: profile.email,
    role: profile.role,
    logoUrl: profile.logoUrl,
    username: profile.username,
    walletBalanceCents: profile.walletBalanceCents,
    onboardingText: profile.onboardingText,
    hasCompletedOnboarding: profile.hasCompletedOnboarding,
    // Un compte /v1/me est une personne : l'appartenance à un média est du
    // RBAC de workspace, jamais une identité publique.
    type: 'PERSONAL' as const,
  };
});

// ⚠️ `cache()` (React) et non `unstable_cache()` : les fonctions appellent
// goFetch → createClient (@qoe/supabase/server) → cookies(), une Dynamic API
// interdite dans le scope unstable_cache (Next 16). cache() déduplique par
// requête sans cette restriction — le revalidate basé sur le temps n'a pas
// d'équivalent ici, donc ces widgets sont re-fetchés à chaque rendu (léger).
export const getCachedSystemConfig = cache(async () => {
  return goFetch<Record<string, string>>('/v1/home/config');
});

export const getCachedTrends = cache(async () => {
  return goFetch<Array<{ id: string; hashtag: string; count: number }>>('/v1/home/trends?limit=5');
});

export const getCachedPromos = cache(async () => {
  return goFetch<
    Array<{
      id: string;
      title: string;
      description: string;
      ctaText: string | null;
      ctaUrl: string | null;
      imageUrl: string | null;
      isActive: boolean;
    }>
  >('/v1/home/promos?limit=3');
});
