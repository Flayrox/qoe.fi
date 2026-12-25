// =====================================================================
// 🎛️ Studio mobile — espace de travail courant
// =====================================================================
// Résout la publication personnelle du compte connecté (GET /v1/users/me
// → publisherId). Les vues studio réutilisent les endpoints JWT du studio
// web (articles, agenda, audience, revenus, médias, réglages) : aucun
// contrat parallèle, aucune donnée inventée.
// =====================================================================

import { useMe } from '@/hooks/use-me';
import type { MyProfileData } from '@qoe/sdk/mobile';

export interface StudioWorkspace {
  me: MyProfileData | null;
  publisherId: string | null;
  isCreator: boolean;
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
}

export function useStudioWorkspace(): StudioWorkspace {
  const query = useMe();
  const me = query.data ?? null;
  const isCreator = me?.role === 'creator' || me?.role === 'ADMIN';
  return {
    me,
    publisherId: me?.publisherId ?? null,
    isCreator,
    isLoading: query.isPending,
    isError: query.isError,
    refetch: () => {
      void query.refetch();
    },
  };
}
