import { Redirect, useLocalSearchParams } from 'expo-router';

import { ComposeScreen } from '@/features/compose/compose-screen';

// =====================================================================
// ✍️ Route /compose — Compositeur unifié (modal)
// =====================================================================
// Paramètres optionnels :
//   - `mode` : `'thought'` (défaut) ou `'article'` (redirige vers `/studio/articles/new`).
//   - `parentId` + `replyingTo` (+ `parentContent`) → répondre à une pensée (fil).
//   - `repostId` + `quotedAuthor`/`quotedText` → citer une pensée.
// =====================================================================
export default function ComposeRoute() {
  const {
    mode,
    parentId,
    replyingTo,
    parentContent,
    repostId,
    quotedAuthor,
    quotedText,
    quotedArticleId,
    quotedArticleTitle,
    quotedArticleAuthor,
    quotedArticleDomain,
    quotedArticleImage,
    mention,
    initialText,
  } = useLocalSearchParams<{
    mode?: 'thought' | 'article';
    parentId?: string;
    replyingTo?: string;
    parentContent?: string;
    repostId?: string;
    quotedAuthor?: string;
    quotedText?: string;
    quotedArticleId?: string;
    quotedArticleTitle?: string;
    quotedArticleAuthor?: string;
    quotedArticleDomain?: string;
    quotedArticleImage?: string;
    mention?: string;
    initialText?: string;
  }>();

  if (mode === 'article') {
    return <Redirect href="/studio/articles/new" />;
  }

  return (
    <ComposeScreen
      parentId={parentId}
      replyingTo={replyingTo}
      parentContent={parentContent}
      repostId={repostId}
      quotedAuthor={quotedAuthor}
      quotedText={quotedText}
      quotedArticleId={quotedArticleId}
      quotedArticleTitle={quotedArticleTitle}
      quotedArticleAuthor={quotedArticleAuthor}
      quotedArticleDomain={quotedArticleDomain}
      quotedArticleImage={quotedArticleImage}
      mention={mention}
      initialText={initialText}
    />
  );
}
