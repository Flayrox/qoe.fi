// =====================================================================
// 📄 post/[id]/[kind] — Engagement d'un post (likes | reposts | quotes)
// =====================================================================

import { Stack, useLocalSearchParams } from 'expo-router';

import { EngagementScreen, type EngagementKind } from '@/features/engagements/engagement-screen';
import { t } from '@/lib/i18n';

function resolveTitle(kind: EngagementKind): string {
  switch (kind) {
    case 'likes':
      return t('engagement.title_likes', 'J’aime');
    case 'reposts':
      return t('engagement.title_reposts', 'Reposts');
    case 'quotes':
      return t('engagement.title_quotes', 'Citations');
  }
}

export default function PostEngagementRoute() {
  const params = useLocalSearchParams<{ id: string; kind: string }>();
  const kind = (
    params.kind === 'reposts' || params.kind === 'quotes' ? params.kind : 'likes'
  ) as EngagementKind;

  return (
    <>
      <Stack.Screen options={{ title: resolveTitle(kind) }} />
      <EngagementScreen postId={params.id} kind={kind} />
    </>
  );
}
