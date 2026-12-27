// =====================================================================
// 🎛️ Studio mobile — espace de travail courant
// =====================================================================
// Résout les publications accessibles au compte connecté : profil personnel
// (GET /v1/users/me → publisherId) et médias dont il est membre
// (GET /v1/media/workspaces). Le workspace choisi est persisté sur l'appareil
// (AsyncStorage) ; chaque vue studio réutilise ensuite les endpoints JWT du
// studio web avec le publisherId de la publication sélectionnée.
// =====================================================================

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';

import { useMe } from '@/hooks/use-me';
import { apiClient } from '@/lib/api';
import type { MyProfileData } from '@qoe/sdk/mobile';

export type StudioWorkspaceType = 'PERSONAL' | 'MEDIA';

export interface StudioWorkspaceItem {
  /** Identifiant du workspace (publisherId pour le personnel, id média ou publisherId selon l'API). */
  id: string;
  name?: string;
  slug?: string;
  logoUrl?: string | null;
  type: StudioWorkspaceType;
  role?: string | null;
  /** Publication ciblée par les endpoints studio (toujours un Publisher.id). */
  publisherId: string;
}

export interface StudioWorkspace {
  me: MyProfileData | null;
  publisherId: string | null;
  /** Identifiant du média sélectionné (null pour le profil personnel). */
  mediaId: string | null;
  workspaceType: StudioWorkspaceType;
  workspaces: StudioWorkspaceItem[];
  selectedWorkspace: StudioWorkspaceItem | null;
  selectWorkspace: (workspaceId: string) => void;
  refreshWorkspaces: () => Promise<void>;
  /** Mode discrétion : masque les montants financiers (`••• €`) dans le Studio. */
  hideFinancials: boolean;
  toggleHideFinancials: () => void;
  isCreator: boolean;
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
}

interface StudioWorkspaceContextValue extends StudioWorkspace {
  workspacesLoading: boolean;
}

const STORAGE_KEY = 'qoe.studio.workspace';
const StudioWorkspaceContext = createContext<StudioWorkspaceContextValue | null>(null);

function normalizeWorkspace(
  raw: Partial<StudioWorkspaceItem> & { id?: string; type?: string; publisherId?: string },
  fallbackType: StudioWorkspaceType
): StudioWorkspaceItem | null {
  const type: StudioWorkspaceType =
    raw.type === 'MEDIA' || fallbackType === 'MEDIA' ? 'MEDIA' : 'PERSONAL';
  const id = typeof raw.id === 'string' && raw.id ? raw.id : '';
  const publisherId =
    typeof raw.publisherId === 'string' && raw.publisherId
      ? raw.publisherId
      : type === 'PERSONAL'
        ? id
        : '';
  if (!id || !publisherId) return null;
  return {
    id,
    publisherId,
    name: typeof raw.name === 'string' ? raw.name : undefined,
    slug: typeof raw.slug === 'string' ? raw.slug : undefined,
    logoUrl: typeof raw.logoUrl === 'string' ? raw.logoUrl : null,
    type,
    role: typeof raw.role === 'string' ? raw.role : null,
  };
}

function useStudioWorkspaceState(enabled = true): StudioWorkspaceContextValue {
  const query = useMe();
  const me = query.data ?? null;
  const personalCreator =
    me?.role === 'creator' || me?.role === 'superadmin' || me?.role === 'ADMIN';

  const workspacesQuery = useQuery({
    queryKey: ['studio', 'workspaces', me?.id ?? 'anonymous'],
    enabled: enabled && Boolean(me),
    staleTime: 60_000,
    queryFn: async () => {
      const res = await apiClient.getMediaWorkspaces();
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [hideFinancials, setHideFinancials] = useState(false);
  const toggleHideFinancials = useCallback(() => {
    setHideFinancials((prev) => !prev);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void AsyncStorage.getItem(STORAGE_KEY)
      .then((value) => {
        if (active && value) setSelectedId(value);
      })
      .catch(() => {
        // stockage indisponible : le workspace personnel reste le défaut
      })
      .finally(() => {
        if (active) setHydrated(true);
      });
    return () => {
      active = false;
    };
  }, [enabled]);

  const workspaces = useMemo<StudioWorkspaceItem[]>(() => {
    const personalFallback: StudioWorkspaceItem | null = me?.publisherId
      ? {
          id: me.publisherId,
          publisherId: me.publisherId,
          name: me.name ?? me.username ?? undefined,
          slug: me.username ?? undefined,
          logoUrl: me.logoUrl ?? null,
          type: 'PERSONAL',
          role: null,
        }
      : null;

    const data = workspacesQuery.data;
    if (!data) {
      return personalFallback ? [personalFallback] : [];
    }

    const personal = normalizeWorkspace({ ...(data.personal ?? {}), type: 'PERSONAL' }, 'PERSONAL');
    const personalItem =
      personal ??
      (me?.publisherId
        ? ({
            ...personalFallback,
            id: me.publisherId,
            publisherId: me.publisherId,
          } as StudioWorkspaceItem)
        : null);

    const medias = (data.medias ?? [])
      .map((raw) => normalizeWorkspace({ ...raw, type: 'MEDIA' }, 'MEDIA'))
      .filter((item): item is StudioWorkspaceItem => Boolean(item));

    return personalItem ? [personalItem, ...medias] : medias;
  }, [workspacesQuery.data, me]);

  const selectedWorkspace = useMemo<StudioWorkspaceItem | null>(() => {
    if (workspaces.length === 0) return null;
    if (hydrated && selectedId) {
      const found = workspaces.find((workspace) => workspace.id === selectedId);
      if (found) return found;
    }
    return workspaces[0];
  }, [workspaces, hydrated, selectedId]);

  const selectWorkspace = useCallback((workspaceId: string) => {
    setSelectedId(workspaceId);
    void AsyncStorage.setItem(STORAGE_KEY, workspaceId).catch(() => {
      // persistance best-effort
    });
  }, []);

  const publisherId = selectedWorkspace?.publisherId ?? null;
  const workspaceType: StudioWorkspaceType = selectedWorkspace?.type ?? 'PERSONAL';
  const mediaId = workspaceType === 'MEDIA' ? (selectedWorkspace?.id ?? null) : null;
  // Un membre actif d'un média sélectionné peut ouvrir le studio de ce média.
  const mediaMember = workspaceType === 'MEDIA' && Boolean(selectedWorkspace?.role);
  const isCreator = personalCreator || mediaMember;
  const refreshWorkspacesQuery = workspacesQuery.refetch;
  const refreshWorkspaces = useCallback(async () => {
    await refreshWorkspacesQuery();
  }, [refreshWorkspacesQuery]);

  return {
    me,
    publisherId,
    mediaId,
    workspaceType,
    workspaces,
    selectedWorkspace,
    selectWorkspace,
    refreshWorkspaces,
    hideFinancials,
    toggleHideFinancials,
    isCreator,
    isLoading:
      enabled && (query.isPending || (Boolean(me) && workspacesQuery.isPending && !hydrated)),
    isError: query.isError,
    workspacesLoading: workspacesQuery.isPending,
    refetch: () => {
      void query.refetch();
      void workspacesQuery.refetch();
    },
  };
}

export function StudioWorkspaceProvider({ children }: PropsWithChildren) {
  const value = useStudioWorkspaceState();
  return (
    <StudioWorkspaceContext.Provider value={value}>{children}</StudioWorkspaceContext.Provider>
  );
}

export function useStudioWorkspace(): StudioWorkspace {
  const context = useContext(StudioWorkspaceContext);
  const fallback = useStudioWorkspaceState(context === null);
  return context ?? fallback;
}
