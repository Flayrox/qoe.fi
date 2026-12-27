// =====================================================================
// 🔄 use-article-collab-token.ts — Jeton JWT Supabase frais pour Yjs
// =====================================================================
// Récupère un JWT Supabase valide au montage et lors du retour au premier
// plan (`AppState === 'active'`), avec couleur déterministe compatible CSS.
// =====================================================================

import { useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

import { t } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';

export function colorForCollabUser(userId?: string | null): string {
  if (!userId) return 'hsl(21, 90%, 48%)';
  let hash = 0;
  for (let i = 0; i < userId.length; i += 1) {
    hash = (hash * 31 + userId.charCodeAt(i)) >>> 0;
  }
  return `hsl(${hash % 360}, 74%, 52%)`;
}

export function useArticleCollabSession(
  enabled: boolean,
  user?: { id?: string | null; name?: string | null; username?: string | null } | null
) {
  const [token, setToken] = useState('');

  const userId = user?.id;
  const userName = user?.name;
  const userUsername = user?.username;

  const collabUser = useMemo(
    () =>
      userId
        ? {
            name: userName || userUsername || t('studio.collab_editor_fallback', 'Éditeur'),
            color: colorForCollabUser(userId),
          }
        : null,
    [userId, userName, userUsername]
  );

  useEffect(() => {
    if (!enabled) {
      setToken('');
      return;
    }
    let cancelled = false;
    const refreshToken = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const session = data.session;
        const nowSeconds = Math.floor(Date.now() / 1000);
        if (session && (!session.expires_at || session.expires_at - 60 > nowSeconds)) {
          if (!cancelled) setToken(session.access_token);
          return;
        }
        const { data: refreshed } = await supabase.auth.refreshSession();
        const nextToken = refreshed.session?.access_token ?? session?.access_token ?? '';
        if (!cancelled) setToken(nextToken);
      } catch {
        // Silence : l'éditeur reste pleinement utilisable hors-ligne.
      }
    };
    void refreshToken();
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') void refreshToken();
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [enabled]);

  return { token, collabUser };
}
