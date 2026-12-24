import { NativeArticleBodyIOS } from './NativeArticleBody.ios';
import type { NativeArticleBodyProps } from './NativeArticleBody.types';

export function NativeArticleBody(props: NativeArticleBodyProps) {
  return <NativeArticleBodyIOS {...props} />;
}

export * from './NativeArticleBody.types';
