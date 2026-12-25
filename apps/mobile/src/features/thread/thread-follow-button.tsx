// =====================================================================
// ➕ ThreadFollowButton — Bouton « Suivre » du post focus d'un fil
// =====================================================================

import { userKeys } from '@qoe/sdk/mobile';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { NativeButton } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-provider';
import { useMe } from '@/hooks/use-me';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

export function ThreadFollowButton({
  authorId,
  username,
}: {
  authorId: string;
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
    enabled: Boolean(username),
  });

  const isOwn =
    (me?.id && authorId && me.id === authorId) ||
    (user?.id && authorId && user.id === authorId) ||
    (me?.username && username && me.username.toLowerCase() === username.toLowerCase()) ||
    (user?.user_metadata?.username &&
      username &&
      (user.user_metadata.username as string).toLowerCase() === username.toLowerCase());

  if (isOwn || !username || !profile) return null;

  const isFollowing = followingOverride ?? profile.isFollowing ?? false;

  const toggle = async () => {
    if (busy) return;
    const next = !isFollowing;
    setBusy(true);
    setFollowingOverride(next);
    playHaptic(next ? 'ToggleOn' : 'ToggleOff');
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
