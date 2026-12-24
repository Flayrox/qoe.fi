import type { NativeArticleBodyProps } from './NativeArticleBody.types';

// Le rendu natif n'existe pas sur le web : ArticleBody utilise le repli HTML.
export function NativeArticleBody(_props: NativeArticleBodyProps) {
  return null;
}

export * from './NativeArticleBody.types';
