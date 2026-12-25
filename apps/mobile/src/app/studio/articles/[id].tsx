import { useLocalSearchParams } from 'expo-router';

import { ArticleEditorScreen } from '@/features/studio/article-editor-screen';

export default function StudioEditArticleRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ArticleEditorScreen articleId={typeof id === 'string' ? id : undefined} />;
}
