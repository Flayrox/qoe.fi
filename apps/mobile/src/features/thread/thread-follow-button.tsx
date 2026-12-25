// =====================================================================
// ➕ ThreadFollowButton — Bouton « Suivre » du post focus d'un fil
//    (port de .reference/bluesky/.../ThreadItemAnchorFollowButton.tsx)
// =====================================================================
// Résout la publication de l'auteur par son handle (GET /v1/users/{handle})
// pour obtenir le publisherId + l'état `isFollowing`, puis toggle le suivi
// (POST /v1/users/{publisherId}/follow). Masqué pour ses propres posts.
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { NativeButton } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-provider';
import { useMe } from '@/hooks/use-me';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';
import { userKeys } from '@qoe/sdk/mobile';

export function ThreadFollowButton({
  authorId,
  username,
}: {
  /** userId de l'auteur (pour masquer le bouton sur ses propres posts). */
  authorId: string;
  /** Handle de l'auteur (résolution publication → publisherId). */
  username: string;
}) {
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const { session } = useAuth();
  const user = session?.user;

  const [busy, setBusy] = useState(false);
  const [followingOverride, setFollowingOverride] = useState<boolean | null>(null);

  const { data: profile } = useQuery({
    queryKey: userKeys.profile(username),
    queryFn: async () => {
      const res = await apiClient.getUserProfile(username);
      if (!res.ok) return null;
      return res.data;
    },
    enabled: !!username,
  });

  // Détection si c'est mon propre compte (par ID ou par username)
  const isOwn =
    (me?.id && authorId && me.id === authorId) ||
    (user?.id && authorId && user.id === authorId) ||
    (me?.username && username && me.username.toLowerCase() === username.toLowerCase()) ||
    (user?.user_metadata?.username &&
      username &&
      (user.user_metadata.username as string).toLowerCase() === username.toLowerCase());

  if (isOwn) return null;
  if (!username || !profile) return null;

  const isFollowing = followingOverride ?? profile.isFollowing ?? false;

  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    setFollowingOverride(!isFollowing);
    try {
      const res = await apiClient.toggleFollowUser(profile.id);
      if (res.ok) {
        setFollowingOverride(res.data.following);
        await queryClient.invalidateQueries({ queryKey: userKeys.profile(username) });
      } else {
        setFollowingOverride(null);
      }
    } catch {
      setFollowingOverride(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <NativeButton
      label={isFollowing ? t('profile.following', 'Suivi') : t('profile.follow', 'Suivre')}
      onPress={() => void toggle()}
      loading={busy}
      variant={isFollowing ? 'secondary' : 'primary'}
      size="sm"
      style={{ minWidth: 80 }}
    />
  );
}
