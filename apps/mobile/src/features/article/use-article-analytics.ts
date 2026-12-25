// =====================================================================
// 📖 useArticleAnalytics — lecture d'article : vue, temps, session
// =====================================================================
// Envoie les mêmes événements Umami que le web (`article_viewed`,
// `article_reading_session`, `article_completed`, `article_skimmé`) et la
// session de lecture à Go (`/v1/tracking/reading-session`) pour les
// statistiques créateur et l'historique de lecture.
// =====================================================================

import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { EVENTS } from '@qoe/analytics/events';
import { classifyReadingStatus } from '@qoe/analytics/native';
import { apiClient } from '@/lib/api';
import { trackAnalyticsEvent } from '@/lib/analytics';
import { scrollDepthPercent, shouldReportReading } from './article-analytics-core';

export interface ArticleAnalyticsInput {
  articleId?: string;
  slug: string;
  readingTimeMinutes: number;
  enabled: boolean;
}

export function useArticleAnalytics({
  articleId,
  slug,
  readingTimeMinutes,
  enabled,
}: ArticleAnalyticsInput): {
  onScrollMetrics: (event: {
    nativeEvent: {
      contentOffset: { y: number };
      contentSize: { height: number };
      layoutMeasurement: { height: number };
    };
  }) => void;
} {
  const maxScrollRef = useRef(0);
  const dwellRef = useRef(0);
  const reportedRef = useRef(false);
  const completedRef = useRef(false);
  const viewedRef = useRef<string | null>(null);

  // Vue d'article : une seule fois par article.
  useEffect(() => {
    if (!enabled || !articleId) return;
    if (viewedRef.current === articleId) return;
    viewedRef.current = articleId;
    reportedRef.current = false;
    completedRef.current = false;
    dwellRef.current = 0;
    maxScrollRef.current = 0;
    trackAnalyticsEvent(EVENTS.ARTICLE_VIEWED, {
      articleId,
      slug,
      readingTimeMinutes,
    });
  }, [enabled, articleId, slug, readingTimeMinutes]);

  useEffect(() => {
    if (!enabled || !articleId) return;
    const currentArticleId = articleId;
    const currentSlug = slug;
    const minutes = Math.max(1, readingTimeMinutes);
    let active = AppState.currentState === 'active';
    let done = false;

    const flush = () => {
      if (done) return;
      const dwellSeconds = dwellRef.current;
      const scrollDepth = maxScrollRef.current;
      if (!shouldReportReading(dwellSeconds, scrollDepth)) return;
      done = true;
      reportedRef.current = true;

      const status = classifyReadingStatus(dwellSeconds, scrollDepth, minutes);
      trackAnalyticsEvent(EVENTS.ARTICLE_READING_SESSION, {
        articleId: currentArticleId,
        slug: currentSlug,
        source: 'direct',
        status,
        scrollDepth,
        dwellSeconds,
        readingTimeMinutes: minutes,
      });
      if (status === 'SKIM') {
        trackAnalyticsEvent(EVENTS.ARTICLE_SKIMMED, {
          articleId: currentArticleId,
          slug: currentSlug,
          scrollDepth,
          dwellSeconds,
        });
      }
      if (status === 'READ_COMPLETE' && !completedRef.current) {
        completedRef.current = true;
        trackAnalyticsEvent(EVENTS.ARTICLE_COMPLETED, {
          articleId: currentArticleId,
          slug: currentSlug,
          source: 'direct',
          dwellSeconds,
          readingTimeMinutes: minutes,
        });
      }

      // Même destination que le beacon web `/api/analytics/reading-session` :
      // la route Go qui alimente ReadingSession et les stats créateur.
      void apiClient.recordReadingSession({
        articleId: currentArticleId,
        source: 'direct',
        status,
        scrollDepth,
        dwellSeconds,
        readingTimeMinutes: minutes,
      });
    };

    const timer = setInterval(() => {
      if (!active || done) return;
      dwellRef.current += 1;
      if (!completedRef.current) {
        const status = classifyReadingStatus(dwellRef.current, maxScrollRef.current, minutes);
        if (status === 'READ_COMPLETE') {
          completedRef.current = true;
          trackAnalyticsEvent(EVENTS.ARTICLE_COMPLETED, {
            articleId: currentArticleId,
            slug: currentSlug,
            source: 'direct',
            dwellSeconds: dwellRef.current,
            readingTimeMinutes: minutes,
          });
        }
      }
    }, 1000);

    const subscription = AppState.addEventListener('change', (state) => {
      active = state === 'active';
      if (!active) flush();
    });

    return () => {
      clearInterval(timer);
      subscription.remove();
      flush();
    };
  }, [enabled, articleId, slug, readingTimeMinutes]);

  const onScrollMetrics = useCallback(
    (event: {
      nativeEvent: {
        contentOffset: { y: number };
        contentSize: { height: number };
        layoutMeasurement: { height: number };
      };
    }) => {
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      const percent = scrollDepthPercent(
        contentOffset.y,
        contentSize.height,
        layoutMeasurement.height
      );
      if (percent > maxScrollRef.current) maxScrollRef.current = percent;
    },
    []
  );

  return { onScrollMetrics };
}
