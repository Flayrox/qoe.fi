// =====================================================================
// 🌱 OnboardingScreen — Parcours d'accueil lecteur (/onboarding)
// =====================================================================
// Skippable : sélection des thèmes via NativeFilterChip, puis créateurs
// recommandés avec bouton Suivre optimiste → POST /v1/me/onboarding-complete.
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ArrowRight, Check, Compass, Plus, Sparkles, Users } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  CertifiedBadge,
  NativeAvatar,
  NativeBadge,
  NativeButton,
  NativeCard,
  NativeEmptyState,
  NativeErrorState,
  NativeFilterChip,
  NativeLoadingState,
  NativeScreen,
  NativeText,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import type { OnboardingCreator } from '@qoe/sdk/mobile';

type Step = 'topics' | 'creators';

export function OnboardingScreen() {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();

  const [step, setStep] = useState<Step>('topics');
  const [selectedCategories, setSelectedCategories] = useState<Set<string>>(() => new Set());
  const [selectedSubtopics, setSelectedSubtopics] = useState<Set<string>>(() => new Set());
  const [followedCreators, setFollowedCreators] = useState<Set<string>>(() => new Set());
  const [submitting, setSubmitting] = useState(false);

  const query = useQuery({
    queryKey: ['home', 'onboarding'],
    queryFn: async () => {
      const res = await apiClient.getOnboardingData();
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    staleTime: 5 * 60_000,
  });

  const categories = query.data?.categories ?? [];
  const creators = query.data?.suggestedCreators ?? [];

  const toggleInSet = (setter: React.Dispatch<React.SetStateAction<Set<string>>>, id: string) => {
    playHaptic('Selection');
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleFollow = (creator: OnboardingCreator) => {
    const already = followedCreators.has(creator.id);
    playHaptic(already ? 'ToggleOff' : 'ToggleOn');
    setFollowedCreators((prev) => {
      const next = new Set(prev);
      if (already) next.delete(creator.id);
      else next.add(creator.id);
      return next;
    });
  };

  const finish = async (skip = false) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await apiClient.completeOnboarding(
        skip
          ? {}
          : {
              interests: [...selectedCategories],
              subtopics: [...selectedSubtopics],
              creatorsToFollow: [...followedCreators],
            }
      );
      if (!res.ok && !skip) {
        playHaptic('Error');
        Toast.show(res.error || t('onboarding.error_save', 'Enregistrement impossible.'), 'error');
        return;
      }
      if (!skip) playHaptic('Success');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['me'] }),
        queryClient.invalidateQueries({ queryKey: ['feed'] }),
      ]);
      router.replace('/');
    } catch {
      if (skip) {
        router.replace('/');
      } else {
        playHaptic('Error');
        Toast.show(t('onboarding.error_save', 'Enregistrement impossible.'), 'error');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const totalTopicsSelected = selectedCategories.size + selectedSubtopics.size;

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <CustomSubHeader
        title={t('onboarding.title', 'Bienvenue')}
        subtitle={
          step === 'topics'
            ? t('onboarding.step_1', 'Étape 1 sur 2')
            : t('onboarding.step_2', 'Étape 2 sur 2')
        }
        hideBackButton={step === 'topics'}
        onBackPress={() => {
          playHaptic('Light');
          setStep('topics');
        }}
      />

      <NativeScreen
        scroll
        edges={['left', 'right']}
        padded
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 68 }]}
      >
        {/* Barre de progression + action Passer */}
        <View style={styles.progressRow}>
          <View style={styles.progressTrackWrap}>
            <View style={[styles.progressDot, { backgroundColor: palette.primary }]} />
            <View
              style={[
                styles.progressDot,
                {
                  backgroundColor: step === 'creators' ? palette.primary : palette.borderStrong,
                },
              ]}
            />
          </View>
          <NativeButton
            label={t('onboarding.skip', 'Passer')}
            variant="ghost"
            size="sm"
            disabled={submitting}
            onPress={() => void finish(true)}
          />
        </View>

        <View style={styles.intro}>
          <View style={[styles.heroIcon, { backgroundColor: palette.primarySoft }]}>
            {step === 'topics' ? (
              <Compass size={22} color={palette.primary} strokeWidth={2} />
            ) : (
              <Users size={22} color={palette.primary} strokeWidth={2} />
            )}
          </View>
          <NativeText variant="editorialTitle">
            {step === 'topics'
              ? t('onboarding.topics_heading', 'Qu’avez-vous envie de lire ?')
              : t('onboarding.creators_heading', 'Quelques voix à découvrir')}
          </NativeText>
          <NativeText variant="footnote" tone="secondary">
            {step === 'topics'
              ? t(
                  'onboarding.topics_desc',
                  'Choisissez vos centres d’intérêt pour personnaliser votre fil. Vous pourrez tout modifier plus tard.'
                )
              : t(
                  'onboarding.creators_desc',
                  'Suivez des créateurs et publications recommandés pour démarrer votre lecture.'
                )}
          </NativeText>
        </View>

        {query.isPending ? (
          <NativeLoadingState label={t('common.loading', 'Chargement...')} />
        ) : query.isError ? (
          <NativeErrorState
            message={t('onboarding.load_error', 'Impossible de charger les suggestions.')}
            onRetry={() => void query.refetch()}
            retryLabel={t('common.retry', 'Réessayer')}
          />
        ) : step === 'topics' ? (
          categories.length === 0 ? (
            <NativeEmptyState
              icon={<Sparkles size={26} color={palette.primary} strokeWidth={1.85} />}
              message={t(
                'onboarding.topics_empty',
                'Aucune thématique disponible pour le moment. Vous pouvez continuer.'
              )}
            />
          ) : (
            <View style={styles.categoriesList}>
              {categories.map((cat) => {
                const catSelected = selectedCategories.has(cat.slug || cat.id);
                const catKey = cat.slug || cat.id;
                return (
                  <NativeCard key={cat.id} variant="outlined" padding="md" style={styles.catCard}>
                    <View style={styles.catHeader}>
                      <NativeText variant="subheading" style={styles.flexShrink}>
                        {cat.name}
                      </NativeText>
                      <NativeFilterChip
                        label={
                          catSelected
                            ? t('onboarding.selected', 'Choisi')
                            : t('onboarding.select_topic', 'Choisir')
                        }
                        selected={catSelected}
                        tone="brand"
                        icon={
                          catSelected ? (
                            <Check size={14} color={palette.primary} strokeWidth={2.2} />
                          ) : undefined
                        }
                        onPress={() => toggleInSet(setSelectedCategories, catKey)}
                      />
                    </View>
                    {cat.subtopics.length > 0 ? (
                      <View style={styles.chipWrap}>
                        {cat.subtopics.map((sub) => {
                          const subKey = sub.slug || sub.id;
                          return (
                            <NativeFilterChip
                              key={sub.id}
                              label={sub.name}
                              selected={selectedSubtopics.has(subKey)}
                              onPress={() => toggleInSet(setSelectedSubtopics, subKey)}
                            />
                          );
                        })}
                      </View>
                    ) : null}
                  </NativeCard>
                );
              })}
            </View>
          )
        ) : creators.length === 0 ? (
          <NativeEmptyState
            icon={<Users size={26} color={palette.primary} strokeWidth={1.85} />}
            message={t(
              'onboarding.creators_empty',
              'Aucun créateur recommandé pour le moment. Vous pouvez terminer.'
            )}
          />
        ) : (
          <View style={styles.creatorsList}>
            {creators.map((creator) => {
              const following = followedCreators.has(creator.id);
              const name = creator.name || creator.slug || t('onboarding.creator', 'Créateur');
              return (
                <NativeCard
                  key={creator.id}
                  variant="outlined"
                  padding="md"
                  style={styles.creatorCard}
                >
                  <NativeAvatar
                    user={{
                      id: creator.id,
                      name,
                      username: creator.slug,
                      logoUrl: creator.logoUrl,
                      type: 'MEDIA',
                    }}
                    size="md"
                    shape="squircle"
                  />
                  <View style={styles.creatorBody}>
                    <View style={styles.creatorNameRow}>
                      <NativeText variant="bodyStrong" numberOfLines={1} style={styles.flexShrink}>
                        {name}
                      </NativeText>
                      {creator.isCertified ? <CertifiedBadge size={14} /> : null}
                    </View>
                    {creator.slug ? (
                      <NativeText variant="micro" tone="tertiary" numberOfLines={1}>
                        @{creator.slug}
                      </NativeText>
                    ) : null}
                    {creator.heroText ? (
                      <NativeText variant="caption" tone="secondary" numberOfLines={2}>
                        {creator.heroText}
                      </NativeText>
                    ) : null}
                  </View>
                  <NativeButton
                    label={
                      following
                        ? t('onboarding.following', 'Suivi')
                        : t('onboarding.follow', 'Suivre')
                    }
                    variant={following ? 'secondary' : 'primary'}
                    size="sm"
                    icon={
                      following ? (
                        <Check size={14} color={palette.text} strokeWidth={2.2} />
                      ) : (
                        <Plus size={14} color={palette.onPrimary} strokeWidth={2.2} />
                      )
                    }
                    onPress={() => toggleFollow(creator)}
                  />
                </NativeCard>
              );
            })}
          </View>
        )}
      </NativeScreen>

      {/* Pied d'action opaque */}
      <View
        style={[
          styles.footer,
          {
            backgroundColor: palette.background,
            borderTopColor: palette.border,
            paddingBottom: Math.max(insets.bottom, 16),
          },
        ]}
      >
        <View style={styles.footerMeta}>
          <NativeBadge
            label={
              step === 'topics'
                ? t('onboarding.topics_count', '{count} sélection(s)', {
                    count: totalTopicsSelected,
                  })
                : t('onboarding.creators_count', '{count} suivi(s)', {
                    count: followedCreators.size,
                  })
            }
            tone={
              (step === 'topics' ? totalTopicsSelected : followedCreators.size) > 0
                ? 'brand'
                : 'neutral'
            }
            size="md"
          />
        </View>
        {step === 'topics' ? (
          <NativeButton
            label={t('onboarding.continue', 'Continuer')}
            variant="primary"
            size="lg"
            fullWidth
            iconRight={<ArrowRight size={18} color={palette.onPrimary} strokeWidth={2.2} />}
            onPress={() => {
              playHaptic('Light');
              setStep('creators');
            }}
          />
        ) : (
          <NativeButton
            label={t('onboarding.finish', 'Découvrir mon fil')}
            variant="primary"
            size="lg"
            fullWidth
            loading={submitting}
            icon={<Check size={18} color={palette.onPrimary} strokeWidth={2.2} />}
            onPress={() => void finish(false)}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    paddingBottom: Spacing.xl,
    gap: Spacing.three,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  progressTrackWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  progressDot: {
    width: 28,
    height: 4,
    borderRadius: 2,
  },
  intro: {
    gap: Spacing.two,
  },
  heroIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoriesList: {
    gap: Spacing.two,
  },
  catCard: {
    gap: Spacing.two,
  },
  catHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  creatorsList: {
    gap: Spacing.two,
  },
  creatorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  creatorBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  creatorNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  flexShrink: {
    flexShrink: 1,
    minWidth: 0,
  },
  footer: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: Spacing.two,
  },
  footerMeta: {
    alignItems: 'center',
  },
});
