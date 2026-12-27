import { formatCompactCount } from '@qoe/formatters';
import {
  Bookmark,
  Highlighter,
  MessageCircle,
  Share as ShareIcon,
  Type,
} from 'lucide-react-native';
import { Pressable, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedProps,
  type AnimatedStyle,
  type SharedValue,
} from 'react-native-reanimated';

import { NATIVE_RADII, NativeGlassSurface, NativeText, useNativeTheme } from '@/components/ui';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

import { articleStyles as styles } from './article-styles';

type ArticleToolbarProps = {
  bottomInset: number;
  animatedStyle: AnimatedStyle<ViewStyle>;
  hidden: SharedValue<boolean>;
  isLocked: boolean;
  annotationsCount: number;
  commentsCount: number;
  bookmarked: boolean;
  locale: string;
  onOpenAnnotations: () => void;
  onOpenComments: () => void;
  onOpenTextSettings: () => void;
  onToggleBookmark: () => void;
  onOpenShare: () => void;
};

export function ArticleToolbar({
  bottomInset,
  animatedStyle,
  hidden,
  isLocked,
  annotationsCount,
  commentsCount,
  bookmarked,
  locale,
  onOpenAnnotations,
  onOpenComments,
  onOpenTextSettings,
  onToggleBookmark,
  onOpenShare,
}: ArticleToolbarProps) {
  const { palette, scheme } = useNativeTheme();
  const animatedPointerProps = useAnimatedProps(() => ({
    pointerEvents: (hidden.value ? 'none' : 'box-none') as 'none' | 'box-none',
  }));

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
            onOpenAnnotations();
          }}
          disabled={isLocked}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={t('annotations.title', 'Annotations')}
          style={({ pressed }) => [
            styles.toolbarAction,
            pressed && styles.toolbarPressed,
            isLocked && styles.toolbarDisabled,
          ]}
        >
          <Highlighter
            size={19}
            color={annotationsCount > 0 ? palette.primary : palette.text}
            strokeWidth={1.9}
          />
          {annotationsCount > 0 ? (
            <NativeText variant="counter" tone="secondary" tabularNums>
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
          onPress={() => {
            playHaptic('Light');
            onOpenTextSettings();
          }}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={t('article.text_size', 'Taille du texte')}
          style={({ pressed }) => [styles.toolbarAction, pressed && styles.toolbarPressed]}
        >
          <Type size={19} color={palette.text} strokeWidth={1.9} />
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
          <Bookmark
            size={19}
            color={bookmarked ? palette.engagementBookmark : palette.text}
            fill={bookmarked ? palette.engagementBookmark : 'transparent'}
            strokeWidth={bookmarked ? 2.2 : 1.9}
          />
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
