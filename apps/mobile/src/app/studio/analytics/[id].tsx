// Route /studio/analytics/[id] — statistiques détaillées d'un article.

import { useLocalSearchParams } from 'expo-router';

import { StudioArticleAnalyticsScreen } from '@/features/studio/studio-article-analytics-screen';

export default function StudioArticleAnalyticsRoute() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return <StudioArticleAnalyticsScreen articleId={typeof id === 'string' ? id : undefined} />;
}
