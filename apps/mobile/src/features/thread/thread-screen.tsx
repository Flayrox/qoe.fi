// =====================================================================
// 🧵 ThreadScreen — Fil complet d'une pensée (v2, bord-à-bord OLED)
// =====================================================================
// - P0 Fix bouton Retour : `CustomSubHeader` safe-area qui reste
//   accessible et réapparaît immédiatement au scroll-up (`deltaY < -6`).
// - P0 Fix lignes de fil fausses : `showParentLine` uniquement pour un
//   vrai lien parent→enfant (`depth > 0`), zéro hack `marginTop: -500`.
// - `EdgeFadeView` haut + bas, `keyboardDismissMode="interactive"`,
//   100 % Lucide, `useNativeTheme()`, 0 hex brut.
// =====================================================================

import { feedKeys } from '@qoe/sdk/mobile';
import { useQuery } from '@tanstack/react-query';
import { Ellipsis } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { EdgeFadeView } from 'react-native-edge-fade';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  CHROME_METRICS,
  SCROLL_CHROME_THRESHOLDS,
} from '@/components/navigation/bottom-chrome-policy';
import { applyScrollYWorklet, useScrollCoordination } from '@/components/scroll/scroll-context';
import { normalizeThought, type NormalizedThought } from '@/components/thought/normalize';
import { PostMenuButton } from '@/components/thought/post-menu';
import { ViewFullThread } from '@/components/thought/view-full-thread';
import {
  ErrorMessage,
  NativeGlassSurface,
  NativeText,
  PostFeedLoadingPlaceholder,
  useNativeTheme,
} from '@/components/ui';
import { repliesMoreLabel } from '@/features/thread/replies-more-label';
import { ThreadAnchorCard } from '@/features/thread/thread-anchor-card';
import { OUTER_SPACE, ThreadPost } from '@/features/thread/thread-post';
import { ThreadReplyComposer } from '@/features/thread/thread-reply-composer';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';

const MAX_VISIBLE_ANCESTORS = 2;
const MAX_VISIBLE_REPLIES = 3;

export function ThreadScreen({ postId }: { postId: string }) {
  const { palette, scheme } = useNativeTheme();
  const insets = useSafeAreaInsets();

  const scrollY = useSharedValue(0);
  const lastScrollY = useSharedValue(0);
  const downAccum = useSharedValue(0);
  const upAccum = useSharedValue(0);
  const isScrollingDown = useSharedValue(false);
  const hasTriggeredCompact = useSharedValue(false);

  // Déstructuration stricte des SharedValues (jamais l'objet entier qui contient onScrollHandler).
  const {
    scrollY: tabScrollY,
    lastScrollY: tabLastScrollY,
    downAccum: tabDownAccum,
    upAccum: tabUpAccum,
    isScrollingDown: tabIsScrollingDown,
    isDragging: tabIsDragging,
    hasTriggeredCompact: tabHasTriggeredCompact,
  } = useScrollCoordination();

  // Synchronise à la fois le header `CustomSubHeader` et la `LiquidTabBar` persistante.
  const onScrollHandler = useAnimatedScrollHandler({
    onBeginDrag: () => {
      'worklet';
      tabIsDragging.value = true;
    },
    onScroll: (event) => {
      'worklet';
      const y = event.contentOffset.y;
      applyScrollYWorklet(
        y,
        scrollY,
        lastScrollY,
        downAccum,
        upAccum,
        isScrollingDown,
        hasTriggeredCompact
      );
      applyScrollYWorklet(
        y,
        tabScrollY,
        tabLastScrollY,
        tabDownAccum,
        tabUpAccum,
        tabIsScrollingDown,
        tabHasTriggeredCompact
      );
    },
    onEndDrag: () => {
      'worklet';
      tabIsDragging.value = false;
    },
    onMomentumEnd: () => {
      'worklet';
      tabIsDragging.value = false;
      if (scrollY.value <= SCROLL_CHROME_THRESHOLDS.topRestoreY) {
        tabIsScrollingDown.value = false;
        tabHasTriggeredCompact.value = false;
        tabDownAccum.value = 0;
        tabUpAccum.value = 0;
      }
    },
  });

  const { data, isPending, isError, refetch } = useQuery({
    queryKey: feedKeys.thread(postId),
    queryFn: async () => {
      const res = await apiClient.getThread(postId);
      if (!res.ok) throw new Error(res.error);
      return res.data.post;
    },
  });

  const [showAllAncestors, setShowAllAncestors] = useState(false);
  const [expandedBranches, setExpandedBranches] = useState<Set<string>>(() => new Set());

  const root = data ? normalizeThought(data) : null;
  const replies: NormalizedThought[] = useMemo(
    () => (data?.replies ?? []).map((r) => normalizeThought(r)),
    [data]
  );

  const ancestors = useMemo(() => {
    const chain: NormalizedThought[] = [];
    let current = root?.parent ?? null;
    while (current) {
      chain.unshift(current);
      current = current.parent ?? null;
    }
    return chain;
  }, [root]);

  const hiddenAncestorCount = Math.max(0, ancestors.length - MAX_VISIBLE_ANCESTORS);
  const visibleAncestors = showAllAncestors
    ? ancestors
    : ancestors.slice(Math.max(0, ancestors.length - MAX_VISIBLE_ANCESTORS));

  const replyTree = useMemo(() => {
    const childrenOf = new Map<string, NormalizedThought[]>();
    for (const r of replies) {
      const key = r.parentId ?? '';
      const list = childrenOf.get(key) ?? [];
      list.push(r);
      childrenOf.set(key, list);
    }
    for (const list of childrenOf.values()) {
      list.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    }
    return childrenOf;
  }, [replies]);

  const toggleBranch = (parentId: string) => {
    setExpandedBranches((prev) => {
      const next = new Set(prev);
      if (next.has(parentId)) next.delete(parentId);
      else next.add(parentId);
      return next;
    });
  };

  if (isPending) {
    return (
      <View style={[styles.container, { backgroundColor: palette.background }]}>
        <CustomSubHeader title={t('thread.title', 'Pensée')} />
        <SafeAreaView edges={['top']} style={styles.flex}>
          <View style={{ paddingTop: 56 }}>
            <PostFeedLoadingPlaceholder count={4} />
          </View>
        </SafeAreaView>
      </View>
    );
  }

  if ((isError && !data) || !root) {
    return (
      <View style={[styles.container, { backgroundColor: palette.background }]}>
        <CustomSubHeader title={t('thread.title', 'Pensée')} />
        <SafeAreaView style={styles.center}>
          <ErrorMessage
            message={t('thread.error', 'Impossible de charger la pensée')}
            onPressTryAgain={() => void refetch()}
          />
        </SafeAreaView>
      </View>
    );
  }

  const hasAncestors = ancestors.length > 0;
  const hasReplies = replies.length > 0;
  const topFade = insets.top + 54;
  const contentTopPadding = insets.top + 60;

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <CustomSubHeader
        title={t('thread.title', 'Pensée')}
        scrollY={scrollY}
        isScrollingDown={isScrollingDown}
        rightComponent={
          <PostMenuButton
            post={root}
            trigger={
              <NativeGlassSurface
                tier="chrome"
                interactive
                colorScheme={scheme}
                borderRadius={CHROME_METRICS.buttonRadius}
                containerStyle={styles.headerGlassBtn}
                style={styles.headerGlassBtn}
              >
                <Ellipsis size={CHROME_METRICS.iconSize} color={palette.text} strokeWidth={2} />
              </NativeGlassSurface>
            }
          />
        }
      />

      <EdgeFadeView
        mode="blur"
        top={topFade}
        bottom={0}
        blurRadius={18}
        curve={{ type: 'stops', values: [1, 0.7, 0.38, 0.14, 0.04, 0] }}
        style={styles.flex}
      >
        <Animated.ScrollView
          style={styles.flex}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingTop: contentTopPadding, paddingBottom: Math.max(insets.bottom, 16) + 156 },
          ]}
          onScroll={onScrollHandler}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustContentInsets={false}
        >
          {/* Ancêtres (vrai lien parent→enfant) */}
          {hiddenAncestorCount > 0 && !showAllAncestors ? (
            <ViewFullThread
              label={`${t('thread.show_more_parents', 'Afficher les pensées précédentes')} (${hiddenAncestorCount})`}
              onPress={() => setShowAllAncestors(true)}
            />
          ) : null}

          {visibleAncestors.map((ancestor, index) => (
            <ThreadPost
              key={ancestor.id}
              post={ancestor}
              showParentLine={index > 0 || (hiddenAncestorCount > 0 && !showAllAncestors)}
              showChildLine
            />
          ))}

          {/* Post focus bord-à-bord hairline */}
          <ThreadAnchorCard post={root} showParentLine={hasAncestors} />

          {/* Arbre des réponses */}
          <View style={styles.repliesSection}>
            <ReplyTree
              parentId={root.id}
              childrenOf={replyTree}
              depth={0}
              expandedBranches={expandedBranches}
              onToggleBranch={toggleBranch}
            />

            {!hasReplies ? (
              <View style={styles.emptyContainer}>
                <NativeText variant="footnote" tone="secondary" align="center">
                  {t('thread.no_replies', 'Aucune réponse pour le moment. Soyez le premier !')}
                </NativeText>
              </View>
            ) : null}
          </View>
        </Animated.ScrollView>
      </EdgeFadeView>

      <ThreadReplyComposer
        postId={root.id}
        replyingTo={root.author.username || root.author.name}
        parentContent={root.content}
        parentAuthor={root.author}
      />
    </View>
  );
}

/** Arbre récursif de réponses : `showParentLine` uniquement si `depth > 0`. */
function ReplyTree({
  parentId,
  childrenOf,
  depth,
  expandedBranches,
  onToggleBranch,
}: {
  parentId: string;
  childrenOf: Map<string, NormalizedThought[]>;
  depth: number;
  expandedBranches: Set<string>;
  onToggleBranch: (parentId: string) => void;
}) {
  const { palette } = useNativeTheme();
  const children = childrenOf.get(parentId) ?? [];
  if (children.length === 0) return null;

  const isExpanded = expandedBranches.has(parentId);
  const visible = isExpanded ? children : children.slice(0, MAX_VISIBLE_REPLIES);
  const hiddenCount = children.length - visible.length;

  return (
    <>
      {visible.map((child) => {
        const grandChildren = childrenOf.get(child.id) ?? [];
        const hasChild = grandChildren.length > 0;
        return (
          <View key={child.id}>
            <ThreadPost
              post={child}
              showParentLine={depth > 0}
              showChildLine={hasChild}
              indent={depth}
            />
            <ReplyTree
              parentId={child.id}
              childrenOf={childrenOf}
              depth={depth + 1}
              expandedBranches={expandedBranches}
              onToggleBranch={onToggleBranch}
            />
          </View>
        );
      })}

      {hiddenCount > 0 ? (
        <Pressable
          onPress={() => onToggleBranch(parentId)}
          style={[styles.showMoreReplies, { borderBottomColor: palette.border }]}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={repliesMoreLabel(hiddenCount, t)}
        >
          <NativeText variant="footnoteStrong" tone="brand">
            {repliesMoreLabel(hiddenCount, t)}
          </NativeText>
        </Pressable>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  repliesSection: {
    paddingBottom: 24,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  emptyContainer: {
    paddingVertical: 28,
    paddingHorizontal: OUTER_SPACE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  showMoreReplies: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: OUTER_SPACE,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerGlassBtn: {
    width: CHROME_METRICS.buttonSize,
    height: CHROME_METRICS.buttonSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
