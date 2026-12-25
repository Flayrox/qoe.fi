// =====================================================================
// 💬 ThreadReplyComposer — Réponse à une pensée (GlassComposer v2)
// =====================================================================
// Ne détourne plus l'avatar vers le Drawer (retour UX P0).
// =====================================================================

import { feedKeys } from '@qoe/sdk/mobile';
import { useQueryClient } from '@tanstack/react-query';

import { GlassComposer } from '@/components/composer/glass-composer';
import { NativeAvatar } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-provider';
import { useMe } from '@/hooks/use-me';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';

export function ThreadReplyComposer({
  postId,
  replyingTo,
}: {
  postId: string;
  replyingTo?: string | null;
  parentContent?: string | null;
}) {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const { data: me } = useMe();
  const user = session?.user;

  const userAvatarProps = {
    id: me?.id ?? user?.id,
    name: me?.name || (user?.user_metadata?.full_name as string) || 'Utilisateur',
    username: me?.username || (user?.user_metadata?.username as string) || 'user',
    logoUrl: me?.logoUrl || (user?.user_metadata?.avatar_url as string | undefined),
  };

  const handleSubmit = async (text: string) => {
    const res = await apiClient.createThought(text.trim(), {
      parentId: postId,
    });

    if (!res.ok) {
      throw new Error(res.error || t('compose.error', "Impossible d'envoyer la réponse"));
    }

    await queryClient.invalidateQueries({ queryKey: feedKeys.all });
    await queryClient.invalidateQueries({ queryKey: feedKeys.thread(postId) });
  };

  return (
    <GlassComposer
      placeholder={
        replyingTo
          ? t('thread.reply_to_user', 'Répondre à @{user}…', { user: replyingTo })
          : t('thread.write_reply', 'Écrire votre réponse…')
      }
      onSubmit={handleSubmit}
      avatar={<NativeAvatar user={userAvatarProps} size="sm" />}
    />
  );
}
