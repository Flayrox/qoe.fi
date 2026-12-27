import { router } from 'expo-router';
import { ChevronLeft, Ellipsis, Settings } from 'lucide-react-native';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeOut, type AnimatedStyle } from 'react-native-reanimated';

import { LiquidElasticButton } from '@/components/liquid-tab-bar/LiquidElasticButton';
import { CHROME_METRICS } from '@/components/navigation/bottom-chrome-policy';
import { NativeGlassSurface, NativeText, useNativeTheme } from '@/components/ui';
import { ProfileMenuButton } from '@/features/profile/profile-menu';
import { t } from '@/lib/i18n';

import { profileStyles as styles } from './profile-styles';

type ProfileGlassHeaderProps = {
  headerHeight: number;
  topInset: number;
  isTabRoot: boolean;
  isOwn: boolean;
  handle: string;
  displayName: string;
  headerSubtitle: string;
  targetUserId: string | null;
  isFollowing: boolean;
  followRequested: boolean;
  followBusy: boolean;
  stickyFollowInteractive: boolean;
  reduceMotion: boolean;
  glassHeaderBgStyle: AnimatedStyle<ViewStyle>;
  headerTitleStyle: AnimatedStyle<ViewStyle>;
  onNavigateBack?: () => void;
  onToggleFollow: () => void;
};

export function ProfileGlassHeader({
  headerHeight,
  topInset,
  isTabRoot,
  isOwn,
  handle,
  displayName,
  headerSubtitle,
  targetUserId,
  isFollowing,
  followRequested,
  followBusy,
  stickyFollowInteractive,
  reduceMotion,
  glassHeaderBgStyle,
  headerTitleStyle,
  onNavigateBack,
  onToggleFollow,
}: ProfileGlassHeaderProps) {
  const { palette, scheme } = useNativeTheme();
  const followLabel = isFollowing
    ? t('profile.following', 'Abonné')
    : followRequested
      ? t('profile.requested', 'Demandé')
      : t('profile.follow', 'Suivre');

  return (
    <View style={[styles.glassHeaderRoot, { height: headerHeight }]} pointerEvents="box-none">
      <Animated.View style={[StyleSheet.absoluteFill, glassHeaderBgStyle]} pointerEvents="none">
        <NativeGlassSurface
          tier="chrome"
          borderRadius={0}
          colorScheme={scheme}
          style={[styles.glassHeaderSurface, { borderBottomColor: palette.border }]}
        />
      </Animated.View>

      <View style={[styles.glassHeaderRow, { paddingTop: topInset }]} pointerEvents="box-none">
        <View style={styles.headerSideSlot} pointerEvents="box-none">
          {!isTabRoot ? (
            <LiquidElasticButton
              size={CHROME_METRICS.buttonSize}
              borderRadius={CHROME_METRICS.buttonRadius}
              onPress={() => {
                if (onNavigateBack) onNavigateBack();
                else router.back();
              }}
              accessibilityLabel={t('common.back', 'Retour')}
              icon={
                <ChevronLeft
                  size={CHROME_METRICS.iconSize}
                  color={palette.text}
                  strokeWidth={2.2}
                />
              }
            />
          ) : null}
        </View>

        <Animated.View style={[styles.headerTitleWrap, headerTitleStyle]} pointerEvents="none">
          <NativeText variant="subheading" numberOfLines={1} align="center">
            {displayName}
          </NativeText>
          <NativeText variant="micro" tone="secondary" tabularNums numberOfLines={1} align="center">
            {headerSubtitle}
          </NativeText>
        </Animated.View>

        <View style={styles.headerRightGroup} pointerEvents="box-none">
          {isOwn ? (
            <LiquidElasticButton
              size={CHROME_METRICS.buttonSize}
              borderRadius={CHROME_METRICS.buttonRadius}
              onPress={() => router.push('/settings')}
              accessibilityLabel={t('profile.settings', 'Paramètres')}
              icon={
                <Settings size={CHROME_METRICS.iconSize - 1} color={palette.text} strokeWidth={2} />
              }
            />
          ) : (
            <>
              <ProfileMenuButton
                username={handle}
                isOwn={false}
                targetUserId={targetUserId}
                trigger={
                  <NativeGlassSurface
                    tier="chrome"
                    interactive
                    colorScheme={scheme}
                    borderRadius={CHROME_METRICS.buttonRadius}
                    containerStyle={styles.headerGlassTrigger}
                    style={styles.headerGlassTrigger}
                  >
                    <Ellipsis
                      size={CHROME_METRICS.iconSize - 1}
                      color={palette.text}
                      strokeWidth={2}
                    />
                  </NativeGlassSurface>
                }
              />
              {stickyFollowInteractive ? (
                <Animated.View
                  entering={reduceMotion ? undefined : FadeIn.duration(180)}
                  exiting={reduceMotion ? undefined : FadeOut.duration(140)}
                >
                  <Pressable
                    onPress={onToggleFollow}
                    disabled={followBusy}
                    accessibilityRole="button"
                    accessibilityLabel={followLabel}
                    style={({ pressed }) => [
                      styles.stickyFollowPill,
                      {
                        backgroundColor: isFollowing ? palette.surfaceElevated : palette.text,
                        borderColor: palette.border,
                        borderWidth: isFollowing ? StyleSheet.hairlineWidth : 0,
                      },
                      pressed && styles.iconPressed,
                    ]}
                  >
                    <NativeText
                      variant="footnoteStrong"
                      color={isFollowing ? palette.text : palette.background}
                      numberOfLines={1}
                    >
                      {followLabel}
                    </NativeText>
                  </Pressable>
                </Animated.View>
              ) : null}
            </>
          )}
        </View>
      </View>
    </View>
  );
}
