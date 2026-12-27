// =====================================================================
// 🧪 GlassComposer — Boîte de saisie Liquid Glass morphante (v2)
// =====================================================================
// - Mode `bottom` : enveloppé dans `NativeKeyboardStickyView` (suivi
//   clavier 120 Hz, zéro trou fixe de 34px au-dessus du clavier).
// - Mode `floating` : positionnée à `floatingTop` (popover de sélection
//   d'article) avec `collapsedSlot` optionnel.
// - Surface `NativeGlassSurface tier="chrome"` (0 `AdaptiveGlassView`,
//   0 hex brut, 100 % Lucide `CornerDownLeft` / `Send` / `Plus`).
// - Zéro bouton mort : `+` ouvre `/compose` en mode bottom ; `@` retiré.
// =====================================================================

import { router } from 'expo-router';
import { CornerDownLeft, Plus, Send } from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
  type TextInputInstance,
} from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LiquidElasticButton } from '@/components/liquid-tab-bar/LiquidElasticButton';
import { NativeGlassSurface, NativeKeyboardStickyView, useNativeTheme } from '@/components/ui';
import { calculateWeightedCharCount } from '@/features/compose/char-count';
import { useReduceMotion } from '@/hooks/use-user-settings';
import { useServerContentLimits } from '@/hooks/use-server-content-limits';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { SPRING_ELASTIC, SPRING_FLUID } from '@/lib/motion';

export interface GlassComposerProps {
  /** Placeholder de l'input une fois développé. */
  placeholder: string;
  /** Envoi : résout → vide/replie/ferme clavier ; rejette → Alert. */
  onSubmit: (text: string) => Promise<void> | void;
  /** Contenu du bouton avatar de gauche (mode bottom uniquement). */
  avatar?: React.ReactNode;
  /** Action optionnelle du bouton avatar (omis par défaut en fil). */
  onAvatarPress?: () => void;
  /** Label d'accessibilité du bouton avatar. */
  avatarAccessibilityLabel?: string;
  /** Aperçu (extrait cité, note…) affiché au-dessus de l'input développé. */
  quotedChip?: React.ReactNode;
  /** Mode `floating` : rendu personnalisé de l'état replié. */
  collapsedSlot?: (api: { expand: () => void }) => React.ReactNode;
  /** false → l'overlay du slot ne réagit pas au tap. Défaut : true. */
  slotExpandable?: boolean;
  position?: 'bottom' | 'floating';
  /** Démarre immédiatement développé. */
  initialExpanded?: boolean;
  /** Top en pixels du mode floating. */
  floatingTop?: number;
  /** Hauteur développée (défaut 120). */
  expandedHeight?: number;
  /** Marge basse quand le clavier est fermé (ex. au-dessus de `LiquidTabBar`). */
  closedBottomOffset?: number;
  /** Action optionnelle pour le bouton `+` (mode bottom, défaut `/compose`). */
  onPressExpandCompose?: () => void;
}

export function GlassComposer({
  placeholder,
  onSubmit,
  avatar,
  onAvatarPress,
  avatarAccessibilityLabel,
  quotedChip,
  collapsedSlot,
  slotExpandable = true,
  position = 'bottom',
  initialExpanded = false,
  floatingTop = 0,
  expandedHeight = 120,
  closedBottomOffset,
  onPressExpandCompose,
}: GlassComposerProps) {
  const { palette, scheme } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const serverLimits = useServerContentLimits();
  const charLimit = serverLimits.penseeCharLimit;
  const reduceMotion = useReduceMotion();
  const inputRef = useRef<TextInputInstance>(null);

  const [text, setText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const [slotCollapsed, setSlotCollapsed] = useState(() => Boolean(collapsedSlot));

  const isExpanded = useSharedValue(initialExpanded ? 1 : 0);
  const boxScale = useSharedValue(1);
  const sendScale = useSharedValue(1);

  useEffect(() => {
    if (position !== 'bottom') return;
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setIsKeyboardOpen(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setIsKeyboardOpen(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [position]);

  useEffect(() => {
    if (initialExpanded) {
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, [initialExpanded]);

  const collapse = () => {
    if (reduceMotion) {
      isExpanded.value = 0;
      boxScale.value = 1;
    } else {
      isExpanded.value = withTiming(0, {
        duration: 180,
        easing: Easing.bezier(0.25, 0.1, 0.25, 1.0),
      });
      boxScale.value = withSpring(1.0, SPRING_FLUID);
    }
    if (collapsedSlot) setSlotCollapsed(true);
  };

  const expand = () => {
    if (reduceMotion) {
      isExpanded.value = 1;
      boxScale.value = 1;
    } else {
      isExpanded.value = withTiming(1, {
        duration: 210,
        easing: Easing.bezier(0.16, 1, 0.3, 1),
      });
    }
    if (collapsedSlot) setSlotCollapsed(false);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    });
  };

  const handleFocus = () => {
    if (reduceMotion) {
      isExpanded.value = 1;
      boxScale.value = 1;
    } else {
      isExpanded.value = withTiming(1, {
        duration: 210,
        easing: Easing.bezier(0.16, 1, 0.3, 1),
      });
      boxScale.value = withSequence(withSpring(1.012, SPRING_FLUID), withSpring(1.0, SPRING_FLUID));
    }
    playHaptic('Light');
  };

  const handleBlur = () => {
    if (!text.trim()) {
      collapse();
    }
  };

  const handleSubmit = async () => {
    const trimmed = text.trim();
    const weightedCount = calculateWeightedCharCount(text);
    if (!trimmed || weightedCount > charLimit || isSubmitting) return;

    setIsSubmitting(true);
    playHaptic('Light');
    if (!reduceMotion) {
      sendScale.value = withSequence(
        withSpring(0.86, SPRING_ELASTIC),
        withSpring(1.0, SPRING_ELASTIC)
      );
    }

    try {
      await onSubmit(trimmed);
      setText('');
      collapse();
      Keyboard.dismiss();
      playHaptic('Success');
    } catch (err: unknown) {
      playHaptic('Error');
      const message =
        err instanceof Error ? err.message : t('common.error_generic', 'Une erreur est survenue');
      Alert.alert(t('common.error_title', 'Erreur'), message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleExpandCompose = () => {
    playHaptic('Light');
    if (onPressExpandCompose) {
      onPressExpandCompose();
      return;
    }
    router.push('/compose');
  };

  const animatedBoxStyle = useAnimatedStyle(() => ({
    height: interpolate(isExpanded.value, [0, 1], [46, expandedHeight]),
    borderRadius: interpolate(isExpanded.value, [0, 1], [23, 20]),
    transform: [{ scale: boxScale.value }],
  }));

  const animatedAvatarSlotStyle = useAnimatedStyle(() => ({
    width: interpolate(isExpanded.value, [0, 1], [46, 0], Extrapolation.CLAMP),
    marginRight: interpolate(isExpanded.value, [0, 1], [8, 0], Extrapolation.CLAMP),
    opacity: interpolate(isExpanded.value, [0, 0.7], [1, 0], Extrapolation.CLAMP),
  }));

  const animatedInlineAvatarStyle = useAnimatedStyle(() => ({
    width: interpolate(isExpanded.value, [0, 0.55], [30, 0], Extrapolation.CLAMP),
    marginRight: interpolate(isExpanded.value, [0, 0.55], [8, 0], Extrapolation.CLAMP),
    opacity: interpolate(isExpanded.value, [0, 0.45], [1, 0], Extrapolation.CLAMP),
  }));

  const animatedCollapsedHintStyle = useAnimatedStyle(() => ({
    opacity: interpolate(isExpanded.value, [0, 0.4], [1, 0], Extrapolation.CLAMP),
    transform: [
      {
        scale: interpolate(isExpanded.value, [0, 0.4], [1, 0.8], Extrapolation.CLAMP),
      },
    ],
  }));

  const animatedToolbarStyle = useAnimatedStyle(() => ({
    opacity: interpolate(isExpanded.value, [0.3, 1], [0, 1], Extrapolation.CLAMP),
    transform: [
      {
        translateY: interpolate(isExpanded.value, [0.3, 1], [8, 0], Extrapolation.CLAMP),
      },
    ],
  }));

  const animatedContentStyle = useAnimatedStyle(() => ({
    opacity: interpolate(isExpanded.value, [0, 0.5], [0, 1], Extrapolation.CLAMP),
    transform: [
      {
        translateY: interpolate(isExpanded.value, [0, 0.5], [8, 0], Extrapolation.CLAMP),
      },
    ],
  }));

  const animatedSendStyle = useAnimatedStyle(() => ({
    transform: [{ scale: sendScale.value }],
  }));

  const animatedQuotedChipStyle = useAnimatedStyle(() => ({
    opacity: interpolate(isExpanded.value, [0.25, 0.85], [0, 1], Extrapolation.CLAMP),
    maxHeight: interpolate(isExpanded.value, [0, 0.65], [0, 46], Extrapolation.CLAMP),
    marginBottom: interpolate(isExpanded.value, [0, 0.65], [0, 6], Extrapolation.CLAMP),
    overflow: 'hidden',
  }));

  const weightedCount = calculateWeightedCharCount(text);
  const canSubmit = text.trim().length > 0 && weightedCount <= charLimit && !isSubmitting;
  const inputMaxHeight = quotedChip ? 48 : 60;
  const bottomPadding = isKeyboardOpen ? 8 : (closedBottomOffset ?? Math.max(insets.bottom, 10));
  // Même recette Liquid Glass iOS 26 que `LiquidTabBar` (zéro `clear` laiteux en sombre,
  // surfaces tonales Material 3 intactes sur Android).
  const glassTintColor =
    Platform.OS === 'ios'
      ? scheme === 'dark'
        ? 'rgba(0, 0, 0, 0.14)'
        : 'rgba(255, 255, 255, 0.24)'
      : undefined;

  const renderToolbar = (showExpandCompose: boolean) => (
    <Animated.View style={[styles.bottomToolbar, animatedToolbarStyle]}>
      <View style={styles.leftActions}>
        {showExpandCompose ? (
          <TouchableOpacity
            style={[styles.circleButton, { backgroundColor: palette.scrim }]}
            activeOpacity={0.7}
            onPress={handleExpandCompose}
            accessibilityRole="button"
            accessibilityLabel={t('compose.open_full', 'Ouvrir l’éditeur complet')}
          >
            <Plus size={18} color={palette.textSecondary} strokeWidth={2} />
          </TouchableOpacity>
        ) : null}
      </View>

      <Animated.View style={animatedSendStyle}>
        <TouchableOpacity
          style={[
            styles.sendButton,
            {
              backgroundColor: canSubmit ? palette.primary : palette.scrim,
            },
          ]}
          disabled={!canSubmit}
          onPress={() => void handleSubmit()}
          accessibilityRole="button"
          accessibilityLabel={t('compose.post', 'Publier')}
          activeOpacity={0.8}
        >
          {isSubmitting ? (
            <ActivityIndicator size="small" color={palette.onPrimary} />
          ) : (
            <Send
              size={15}
              color={canSubmit ? palette.onPrimary : palette.textSecondary}
              strokeWidth={2.1}
            />
          )}
        </TouchableOpacity>
      </Animated.View>
    </Animated.View>
  );

  const useInlineAvatar = Boolean(avatar) && !onAvatarPress && !collapsedSlot;

  const composerBody = (
    <View style={styles.inputRow} pointerEvents="box-none">
      {/* Avatar externe uniquement s'il porte une action dédiée (`onAvatarPress`) */}
      {avatar && !useInlineAvatar ? (
        <Animated.View
          style={[styles.sideButtonWrapper, animatedAvatarSlotStyle]}
          pointerEvents="box-none"
        >
          <LiquidElasticButton
            size={46}
            borderRadius={23}
            onPress={onAvatarPress}
            accessibilityLabel={avatarAccessibilityLabel}
          >
            {avatar}
          </LiquidElasticButton>
        </Animated.View>
      ) : null}

      {/* Boîte principale Liquid Glass unifiée (capsule 46pt façon X iOS 26) */}
      <Animated.View style={[styles.mainBoxWrapper, animatedBoxStyle]}>
        <NativeGlassSurface
          tier="chrome"
          variant="regular"
          tintColor={glassTintColor}
          borderRadius={23}
          colorScheme={scheme}
          containerStyle={StyleSheet.absoluteFill}
          style={StyleSheet.absoluteFill}
        />

        <View style={styles.mainContentContainer}>
          {collapsedSlot ? (
            <>
              <Animated.View style={[styles.composerContent, animatedContentStyle]}>
                {quotedChip ? (
                  <Animated.View style={animatedQuotedChipStyle}>{quotedChip}</Animated.View>
                ) : null}
                <TextInput
                  ref={inputRef}
                  value={text}
                  onChangeText={setText}
                  placeholder={placeholder}
                  placeholderTextColor={palette.textTertiary}
                  onFocus={handleFocus}
                  onBlur={handleBlur}
                  maxLength={charLimit}
                  multiline
                  style={[styles.textInput, { color: palette.text, maxHeight: inputMaxHeight }]}
                />
                {renderToolbar(false)}
              </Animated.View>

              {slotCollapsed ? (
                slotExpandable ? (
                  <Pressable
                    style={styles.slotOverlay}
                    onPress={expand}
                    accessibilityLabel={t('article.selection_title', 'Actions sur le passage')}
                  >
                    {collapsedSlot({ expand })}
                  </Pressable>
                ) : (
                  <View style={styles.slotOverlay}>{collapsedSlot({ expand })}</View>
                )
              ) : null}
            </>
          ) : (
            <>
              {quotedChip ? (
                <Animated.View style={animatedQuotedChipStyle}>{quotedChip}</Animated.View>
              ) : null}

              <View style={styles.inlineInputRow}>
                {useInlineAvatar ? (
                  <Animated.View style={[styles.inlineAvatarWrap, animatedInlineAvatarStyle]}>
                    {avatar}
                  </Animated.View>
                ) : null}

                <TextInput
                  ref={inputRef}
                  value={text}
                  onChangeText={setText}
                  placeholder={placeholder}
                  placeholderTextColor={palette.textTertiary}
                  onFocus={handleFocus}
                  onBlur={handleBlur}
                  maxLength={charLimit}
                  multiline
                  style={[
                    styles.textInput,
                    styles.inlineTextInput,
                    { color: palette.text, maxHeight: inputMaxHeight },
                  ]}
                />
              </View>

              <Animated.View
                pointerEvents="none"
                style={[styles.collapsedHintWrap, animatedCollapsedHintStyle]}
              >
                <View style={[styles.hintCircle, { backgroundColor: palette.scrim }]}>
                  <CornerDownLeft size={15} color={palette.textSecondary} strokeWidth={2} />
                </View>
              </Animated.View>

              {renderToolbar(position === 'bottom')}
            </>
          )}
        </View>
      </Animated.View>
    </View>
  );

  if (position === 'floating') {
    return (
      <View style={[styles.floatingContainer, { top: floatingTop }]} pointerEvents="box-none">
        {composerBody}
      </View>
    );
  }

  return (
    <NativeKeyboardStickyView
      offset={{ closed: 0, opened: 0 }}
      style={[styles.outerContainer, { paddingBottom: bottomPadding }]}
      pointerEvents="box-none"
    >
      {composerBody}
    </NativeKeyboardStickyView>
  );
}

const styles = StyleSheet.create({
  outerContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 18,
    paddingTop: 8,
    backgroundColor: 'transparent',
    zIndex: 99,
  },
  floatingContainer: {
    position: 'absolute',
    left: 12,
    right: 12,
    minHeight: 50,
    backgroundColor: 'transparent',
    zIndex: 99,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: 'transparent',
  },
  mainBoxWrapper: {
    flex: 1,
    position: 'relative',
    overflow: 'hidden',
    borderCurve: 'continuous',
  },
  mainContentContainer: {
    flex: 1,
    paddingHorizontal: 12,
    paddingTop: Platform.OS === 'ios' ? 11 : 8,
    paddingBottom: 8,
    position: 'relative',
    zIndex: 2,
  },
  inlineInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  inlineAvatarWrap: {
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  inlineTextInput: {
    flex: 1,
  },
  slotOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 5,
  },
  composerContent: {
    flex: 1,
  },
  chipContainer: {
    marginBottom: 6,
  },
  textInput: {
    fontSize: 15,
    paddingRight: 36,
    paddingTop: 0,
    paddingBottom: 0,
    minHeight: 24,
    textAlignVertical: 'top',
  },
  collapsedHintWrap: {
    position: 'absolute',
    right: 8,
    top: 8,
  },
  hintCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomToolbar: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 8,
    height: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  leftActions: {
    flexDirection: 'row',
    gap: 8,
  },
  circleButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideButtonWrapper: {
    height: 46,
    overflow: 'hidden',
    flexShrink: 0,
  },
});
