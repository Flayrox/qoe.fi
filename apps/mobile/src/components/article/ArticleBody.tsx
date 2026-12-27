import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { Platform } from 'react-native';
import type { CanonicalDocument } from '@qoe/sdk/mobile';

import { ArticleHtml, type SelectionInfo } from './html-blocks';
import type { HighlightLike } from './html-blocks-core';
import { NativeArticleBody } from './native';
import type { HighlightInk } from '@/features/article/highlight-colors';

interface ErrorBoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class NativeArticleErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(_: Error): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.warn('[NativeArticleBody] Erreur de rendu natif, repli sur ArticleHtml :', error, info);
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

export interface ArticleBodyProps {
  html: string;
  document?: CanonicalDocument;
  /** Échelle de lecture (préférence fontScale, 1 = standard). */
  fontScale?: number;
  fontFamily?: 'serif' | 'sans';
  lineHeightMultiplier?: number;
  textColorOverride?: string;
  onBlockAnnotationsPress?: () => void;
  highlightInks?: Record<string, HighlightInk>;
  highlights?: (HighlightLike | null | undefined)[];
  selection: SelectionInfo | null;
  onSelect: (info: SelectionInfo | null) => void;
  /** Tap court sur un <mark> → le surlignage + sa position (menu d'actions). */
  onHighlightPress?: (highlight: HighlightLike, point: { x: number; y: number }) => void;
  onScrollLock?: (locked: boolean) => void;
  spotlight?: { start: number; end: number; sha: string } | null;
  onSpotlightMeasured?: (tokenWindowY: number) => void;
}

/**
 * Sélecteur de moteur de rendu :
 * - Si document canonique disponible et plateforme Android -> NativeArticleBody (avec repli de secours).
 * - Sinon -> ArticleHtml historique (tokens mesurés).
 */
export function ArticleBody(props: ArticleBodyProps) {
  const {
    html,
    document,
    fontScale = 1,
    fontFamily = 'serif',
    lineHeightMultiplier = 1.65,
    textColorOverride,
    onBlockAnnotationsPress,
    highlightInks,
    highlights,
    selection,
    onSelect,
    onHighlightPress,
    onScrollLock,
    spotlight,
    onSpotlightMeasured,
  } = props;

  const fallback = (
    <ArticleHtml
      html={html}
      fontScale={fontScale}
      fontFamily={fontFamily}
      lineHeightMultiplier={lineHeightMultiplier}
      textColorOverride={textColorOverride}
      onBlockAnnotationsPress={onBlockAnnotationsPress}
      highlightInks={highlightInks}
      highlights={highlights ?? []}
      document={document}
      selection={selection}
      onSelect={onSelect}
      onHighlightPress={onHighlightPress}
      onScrollLock={onScrollLock}
      spotlight={spotlight}
      onSpotlightMeasured={onSpotlightMeasured}
    />
  );

  const hasCustomTypography =
    fontFamily !== 'serif' ||
    lineHeightMultiplier !== 1.65 ||
    Boolean(textColorOverride) ||
    Boolean(highlightInks && Object.keys(highlightInks).length > 0);

  // Si le document canonique est disponible sans personnalisation typographique,
  // on privilégie le moteur natif ; sinon ArticleHtml applique les réglages Aa.
  if ((Platform.OS === 'android' || Platform.OS === 'ios') && document && !hasCustomTypography) {
    return (
      <NativeArticleErrorBoundary fallback={fallback}>
        <NativeArticleBody
          document={document}
          fontScale={fontScale}
          highlights={highlights}
          selection={selection}
          onSelect={onSelect}
          onHighlightPress={onHighlightPress}
          onScrollLock={onScrollLock}
          spotlight={spotlight}
          onSpotlightMeasured={onSpotlightMeasured}
        />
      </NativeArticleErrorBoundary>
    );
  }

  return fallback;
}
