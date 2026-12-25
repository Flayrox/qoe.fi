// =====================================================================
// 🧵 ThoughtFeedSlice — Rendu d'une tranche du feed (post ou fil)
// =====================================================================

import type { FeedSlice } from '@qoe/sdk/mobile';
import { router } from 'expo-router';
import { View } from 'react-native';

import { ThoughtCard } from '@/components/thought/thought-card';
import { ViewFullThread } from '@/components/thought/view-full-thread';
import { t } from '@/lib/i18n';

export function ThoughtFeedSlice({ slice }: { slice: FeedSlice }) {
  const { rootPost, parentPost, targetPost, isIncompleteThread, hiddenIntermediateCount } = slice;

  const openRootThread = () => {
    const targetId = rootPost?.id || parentPost?.id || targetPost.id;
    router.push({ pathname: '/thought/[id]', params: { id: targetId } });
  };

  if (!parentPost && !rootPost) {
    return <ThoughtCard thought={targetPost} />;
  }

  return (
    <View>
      {rootPost ? (
        <ThoughtCard thought={rootPost} showThreadConnectorBottom hideBottomBorder />
      ) : null}

      {isIncompleteThread ? (
        <ViewFullThread
          onPress={openRootThread}
          label={`${t('feed.show_thread', 'Afficher la suite du fil')} (${hiddenIntermediateCount || 1} ${(hiddenIntermediateCount ?? 1) > 1 ? t('feed.messages', 'messages') : t('feed.message', 'message')} ${t('feed.more', 'de plus')})`}
        />
      ) : null}

      {parentPost ? (
        <ThoughtCard
          thought={parentPost}
          showThreadConnectorTop={Boolean(rootPost)}
          showThreadConnectorBottom
          hideBottomBorder
        />
      ) : null}

      <ThoughtCard
        thought={targetPost}
        showThreadConnectorTop={Boolean(parentPost || rootPost)}
        hideBottomBorder={false}
      />
    </View>
  );
}
