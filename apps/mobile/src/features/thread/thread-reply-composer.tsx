// =====================================================================
// 💬 ThreadReplyComposer — Capsule de réponse au-dessus de la tab bar (X iOS 26)
// =====================================================================
// - Au repos : capsule Liquid Glass `46 pt` flottant `10 pt` au-dessus de
//   la `LiquidTabBar` persistante (exact rendu X iOS 26).
// - Au focus : s'élève au-dessus du clavier (`NativeKeyboardStickyView`) et
//   s'étend en carte verre arrondie avec l'aperçu du post parent à l'intérieur.
// =====================================================================

import { feedKeys } from '@qoe/sdk/mobile';
import { useQueryClient } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassComposer } from '@/components/composer/glass-composer';
import { NativeAvatar, NativeText } from '@/components/ui';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';

interface ParentAuthorPreview {
  id?: string | null;
  name?: string | null;
  username?: string | null;
  logoUrl?: string | null;
  type?: string | null;
}

export function ThreadReplyComposer({
  postId,
  replyingTo,
  parentContent,
  parentAuthor,
}: {
  postId: string;
  replyingTo?: string | null;
  parentContent?: string | null;
  parentAuthor?: ParentAuthorPreview | null;
}) {
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();

  // Calé à 10 pt exactement au-dessus de la `LiquidTabBar` (60 pt de haut).
  const tabBarBottom = Platform.OS === 'ios' ? (insets.bottom > 0 ? insets.bottom - 14 : 18) : 16;
  const closedBottomOffset = Platform.OS === 'web' ? 12 : tabBarBottom + 60 + 10;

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

  const cleanHandle = replyingTo ? replyingTo.replace(/^@/, '').trim() : '';
  const trimmedSnippet = parentContent?.replace(/\s+/g, ' ').trim() ?? '';

  const parentPreview =
    cleanHandle || trimmedSnippet ? (
      <View style={styles.previewRow}>
        {parentAuthor ? (
          <NativeAvatar
            user={{
              id: parentAuthor.id,
              name: parentAuthor.name,
              username: parentAuthor.username,
              logoUrl: parentAuthor.logoUrl,
              type: parentAuthor.type,
            }}
            size="xs"
          />
        ) : null}
        <View style={styles.previewTextCol}>
          {cleanHandle ? (
            <NativeText variant="micro" tone="secondary" numberOfLines={1}>
              {t('thread.replying_to_label', 'En réponse à')} @{cleanHandle}
            </NativeText>
          ) : null}
          {trimmedSnippet ? (
            <NativeText variant="caption" tone="tertiary" numberOfLines={1}>
              {trimmedSnippet}
            </NativeText>
          ) : null}
        </View>
      </View>
    ) : undefined;

  const openFullReplyComposer = () => {
    router.push({
      pathname: '/compose',
      params: {
        parentId: postId,
        ...(cleanHandle ? { replyingTo: cleanHandle } : {}),
        ...(trimmedSnippet ? { parentContent: trimmedSnippet.slice(0, 280) } : {}),
      },
    } as Href);
  };

  return (
    <GlassComposer
      placeholder={
        cleanHandle
          ? t('thread.reply_to_user', 'Répondre à @{user}…', { user: cleanHandle })
          : t('thread.write_reply', 'Écrire votre réponse…')
      }
      onSubmit={handleSubmit}
      quotedChip={parentPreview}
      closedBottomOffset={closedBottomOffset}
      expandedHeight={parentPreview ? 148 : 120}
      onPressExpandCompose={openFullReplyComposer}
    />
  );
}

const styles = StyleSheet.create({
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  previewTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
});
