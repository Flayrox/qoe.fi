import { formatCompactCount } from '@qoe/formatters';
import { Bookmark, Layers, MessageCircle, Share as ShareIcon } from 'lucide-react-native';
import { useEffect, useRef } from 'react';
import { Pressable, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  type AnimatedStyle,
  type SharedValue,
} from 'react-native-reanimated';

import { NATIVE_RADII, NativeGlassSurface, NativeText, useNativeTheme } from '@/components/ui';
import { useReduceMotion } from '@/hooks/use-user-settings';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { SPRING_ELASTIC } from '@/lib/motion';

import type { AnnotationLayer } from './annotation-layers';
import { articleStyles as styles } from './article-styles';

type ArticleToolbarProps = {
  bottomInset: number;
  animatedStyle: AnimatedStyle<ViewStyle>;
  hidden: SharedValue<boolean>;
  isLocked: boolean;
  annotationsCount: number;
  activeLayer: AnnotationLayer;
  layerPickerOpen: boolean;
  commentsCount: number;
  bookmarked: boolean;
  locale: string;
  onPressLayers: () => void;
  onLongPressLayers: () => void;
  onOpenComments: () => void;
  onToggleBookmark: () => void;
  onOpenShare: () => void;
};

export function ArticleToolbar({
  bottomInset,
  animatedStyle,
  hidden,
  isLocked,
  annotationsCount,
  activeLayer,
  layerPickerOpen,
  commentsCount,
  bookmarked,
  locale,
  onPressLayers,
  onLongPressLayers,
  onOpenComments,
  onToggleBookmark,
  onOpenShare,
}: ArticleToolbarProps) {
  const { palette, scheme } = useNativeTheme();
  const reduceMotion = useReduceMotion();
  const bookmarkScale = useSharedValue(1);
  const prevBookmarkedRef = useRef(bookmarked);

  useEffect(() => {
    const wasBookmarked = prevBookmarkedRef.current;
    prevBookmarkedRef.current = bookmarked;
    if (bookmarked && !wasBookmarked && !reduceMotion) {
      bookmarkScale.value = withSequence(
        withSpring(1.32, SPRING_ELASTIC),
        withSpring(1, SPRING_ELASTIC)
      );
    }
  }, [bookmarked, reduceMotion, bookmarkScale]);

  const bookmarkAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: bookmarkScale.value }],
  }));

  const animatedPointerProps = useAnimatedProps(() => ({
    pointerEvents: (hidden.value ? 'none' : 'box-none') as 'none' | 'box-none',
  }));

  const layersActive = layerPickerOpen || (activeLayer !== 'all' && activeLayer !== 'off');
  const layersMuted = activeLayer === 'off';

  return (
    <Animated.View
      animatedProps={animatedPointerProps}
      style={[styles.toolbarOuter, { bottom: bottomInset + 12 }, animatedStyle]}
    >
      <NativeGlassSurface
        tier="chrome"
        borderRadius={NATIVE_RADII.pill}
        colorScheme={scheme}
        interactive
        style={styles.toolbarPill}
      >
        <Pressable
          onPress={() => {
            playHaptic('Light');
            onPressLayers();
          }}
          onLongPress={() => {
            playHaptic('Medium');
            onLongPressLayers();
          }}
          disabled={isLocked}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={t('annotations.layers_label', 'Calques et notes')}
          accessibilityState={{ expanded: layerPickerOpen }}
          style={({ pressed }) => [
            styles.toolbarAction,
            layersActive && { backgroundColor: palette.primarySoft },
            pressed && styles.toolbarPressed,
            isLocked && styles.toolbarDisabled,
          ]}
        >
          <Layers
            size={19}
            color={
              layersMuted
                ? palette.textTertiary
                : layersActive || annotationsCount > 0
                  ? palette.primary
                  : palette.text
            }
            strokeWidth={layersActive ? 2.2 : 1.9}
          />
          {!layersMuted && annotationsCount > 0 ? (
            <NativeText
              variant="counter"
              color={layersActive ? palette.primary : palette.textSecondary}
              tabularNums
            >
              {formatCompactCount(annotationsCount, { locale })}
            </NativeText>
          ) : null}
        </Pressable>

        <Pressable
          onPress={() => {
            playHaptic('Light');
            onOpenComments();
          }}
          disabled={isLocked}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={t('comments.title', 'Discussion')}
          style={({ pressed }) => [
            styles.toolbarAction,
            pressed && styles.toolbarPressed,
            isLocked && styles.toolbarDisabled,
          ]}
        >
          <MessageCircle size={19} color={palette.text} strokeWidth={1.9} />
          {commentsCount > 0 ? (
            <NativeText variant="counter" tone="secondary" tabularNums>
              {formatCompactCount(commentsCount, { locale })}
            </NativeText>
          ) : null}
        </Pressable>

        <Pressable
          onPress={onToggleBookmark}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={
            bookmarked
              ? t('article.bookmark_remove', 'Retirer des signets')
              : t('article.bookmark', 'Sauvegarder')
          }
          style={({ pressed }) => [styles.toolbarAction, pressed && styles.toolbarPressed]}
        >
          <Animated.View style={bookmarkAnimatedStyle}>
            <Bookmark
              size={19}
              color={bookmarked ? palette.engagementBookmark : palette.text}
              fill={bookmarked ? palette.engagementBookmark : 'transparent'}
              strokeWidth={bookmarked ? 2.2 : 1.9}
            />
          </Animated.View>
        </Pressable>

        <Pressable
          onPress={() => {
            playHaptic('Light');
            onOpenShare();
          }}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={t('article.share', 'Partager l’article')}
          style={({ pressed }) => [styles.toolbarAction, pressed && styles.toolbarPressed]}
        >
          <ShareIcon size={19} color={palette.text} strokeWidth={1.9} />
        </Pressable>
      </NativeGlassSurface>
    </Animated.View>
  );
}
