import { NativeArticleBodyAndroid } from './NativeArticleBody.android';
import type { NativeArticleBodyProps } from './NativeArticleBody.types';

export function NativeArticleBody(props: NativeArticleBodyProps) {
  return <NativeArticleBodyAndroid {...props} />;
}

export * from './NativeArticleBody.types';
