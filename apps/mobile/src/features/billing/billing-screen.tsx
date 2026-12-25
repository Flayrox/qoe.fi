// =====================================================================
// 💳 BillingScreen — Abonnements, Portefeuille & Qoe Plus (/billing)
// =====================================================================
// Remplace l'ancien lien mort vers qoe.fi/dashboard/wallet.
// 3 onglets via NativeStickyTabs :
//   1. Publications & Newsletters (GET/PATCH/DELETE /v1/me/subscriptions)
//   2. Solde & Facturation (GET /v1/me/billing + portail Stripe)
//   3. Qoe Plus (GET /v1/me/entitlements + Checkout / Portail Stripe)
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  Check,
  CreditCard,
  ExternalLink,
  Headphones,
  Mail,
  Palette,
  Receipt,
  Sparkles,
  Trash2,
  Wallet,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  NativeAvatar,
  NativeBadge,
  NativeButton,
  NativeCard,
  NativeEmptyState,
  NativeErrorState,
  NativeFilterChip,
  NativeLoadingState,
  NativeScreen,
  NativeSheet,
  NativeStickyTabs,
  NativeText,
  NativeToggleRow,
  Toast,
  useNativeTheme,
  type NativeStickyTabItem,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { apiClient, getApiBaseUrl } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { getAccessToken } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import type { ReaderSubscription } from '@qoe/sdk/mobile';

import {
  filterWalletTransactions,
  formatBillingDate,
  formatCentsLocalized,
  formatSignedCents,
  summarizeWalletTransactions,
  transactionTypeKey,
  type BillingTab,
  type BillingTxFilter,
} from './billing-helpers';

async function fetchMyPlusEntitlement(): Promise<boolean> {
  let token = getAccessToken();
  if (!token) {
    try {
      const { data } = await supabase.auth.getSession();
      token = data.session?.access_token ?? null;
    } catch {
      token = null;
    }
  }
  if (!token) return false;
  try {
    const res = await fetch(`${getApiBaseUrl()}/v1/me/entitlements`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return false;
    const json = (await res.json()) as { plus?: boolean; data?: { plus?: boolean } };
    return Boolean(json.plus ?? json.data?.plus);
  } catch {
    return false;
  }
}

export function BillingScreen() {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<BillingTab>('subscriptions');
  const [txFilter, setTxFilter] = useState<BillingTxFilter>('all');
  const [pendingSubId, setPendingSubId] = useState<string | null>(null);
  const [confirmUnsub, setConfirmUnsub] = useState<ReaderSubscription | null>(null);
  const [unsubscribing, setUnsubscribing] = useState(false);
  const [openingCheckout, setOpeningCheckout] = useState(false);
  const [openingPortal, setOpeningPortal] = useState(false);

  const subscriptionsQuery = useQuery({
    queryKey: ['me', 'subscriptions'],
    queryFn: async () => {
      const res = await apiClient.getMySubscriptions();
      if (!res.ok) throw new Error(res.error);
      return res.data.subscriptions ?? [];
    },
  });

  const billingQuery = useQuery({
    queryKey: ['me', 'billing'],
    queryFn: async () => {
      const res = await apiClient.getMyBilling();
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  const plusQuery = useQuery({
    queryKey: ['me', 'entitlements', 'plus'],
    queryFn: fetchMyPlusEntitlement,
    staleTime: 60_000,
  });

  const subscriptions = subscriptionsQuery.data ?? [];
  const billing = billingQuery.data;
  const transactions = useMemo(() => billing?.walletTransactions ?? [], [billing]);
  const summary = useMemo(() => summarizeWalletTransactions(transactions), [transactions]);
  const filteredTx = useMemo(
    () => filterWalletTransactions(transactions, txFilter),
    [transactions, txFilter]
  );
  const isPlus = Boolean(plusQuery.data);

  const tabs: readonly NativeStickyTabItem<BillingTab>[] = [
    {
      key: 'subscriptions',
      label: t('billing.tab_subscriptions', 'Publications'),
      badge: subscriptions.length > 0 ? subscriptions.length : undefined,
    },
    {
      key: 'wallet',
      label: t('billing.tab_wallet', 'Solde & Factures'),
    },
    {
      key: 'plus',
      label: t('billing.tab_plus', 'Qoe Plus'),
      badge: isPlus ? t('billing.plus_active_short', 'Actif') : undefined,
    },
  ];

  const handleToggleReceiveArticles = async (sub: ReaderSubscription, next: boolean) => {
    playHaptic(next ? 'ToggleOn' : 'ToggleOff');
    setPendingSubId(sub.id);
    const prev = queryClient.getQueryData<ReaderSubscription[]>(['me', 'subscriptions']);
    queryClient.setQueryData<ReaderSubscription[]>(['me', 'subscriptions'], (old) =>
      (old ?? []).map((item) => (item.id === sub.id ? { ...item, receiveArticles: next } : item))
    );
    const res = await apiClient.updateMySubscription(sub.id, { receiveArticles: next });
    setPendingSubId(null);
    if (!res.ok) {
      queryClient.setQueryData(['me', 'subscriptions'], prev);
      playHaptic('Error');
      Toast.show(res.error || t('billing.sub_update_error', 'Mise à jour impossible.'), 'error');
      return;
    }
    Toast.show(
      next
        ? t('billing.sub_digest_enabled', 'Réception des articles activée.')
        : t('billing.sub_digest_paused', 'Réception des articles mise en pause.'),
      'success'
    );
  };

  const handleConfirmUnsubscribe = async () => {
    if (!confirmUnsub || unsubscribing) return;
    setUnsubscribing(true);
    const target = confirmUnsub;
    const res = await apiClient.deleteMySubscription(target.id);
    setUnsubscribing(false);
    setConfirmUnsub(null);
    if (!res.ok) {
      playHaptic('Error');
      Toast.show(res.error || t('billing.unsub_error', 'Désabonnement impossible.'), 'error');
      return;
    }
    playHaptic('Success');
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['me', 'subscriptions'] }),
      queryClient.invalidateQueries({ queryKey: ['me', 'billing'] }),
    ]);
    Toast.show(
      t('billing.unsub_done', 'Désabonné de {name}.', { name: target.publisher.name }),
      'success'
    );
  };

  const handleStartPlusCheckout = async () => {
    if (openingCheckout) return;
    playHaptic('Medium');
    setOpeningCheckout(true);
    try {
      const res = await apiClient.startCheckout({ plan: 'plus' });
      if (!res.ok || !res.data?.url) {
        playHaptic('Error');
        Toast.show(
          res.ok
            ? t('billing.checkout_unavailable', 'Paiement indisponible pour le moment.')
            : res.error,
          'error'
        );
        return;
      }
      await WebBrowser.openBrowserAsync(res.data.url);
      void queryClient.invalidateQueries({ queryKey: ['me', 'entitlements', 'plus'] });
      void queryClient.invalidateQueries({ queryKey: ['me', 'billing'] });
    } catch {
      playHaptic('Error');
      Toast.show(t('billing.checkout_error', 'Impossible d’ouvrir le paiement.'), 'error');
    } finally {
      setOpeningCheckout(false);
    }
  };

  const handleOpenPortal = async () => {
    if (openingPortal) return;
    playHaptic('Light');
    setOpeningPortal(true);
    try {
      const res = await apiClient.openBillingPortal();
      if (!res.ok || !res.data?.url) {
        playHaptic('Error');
        Toast.show(
          res.ok
            ? t('billing.portal_unavailable', 'Portail de facturation indisponible.')
            : res.error,
          'error'
        );
        return;
      }
      await WebBrowser.openBrowserAsync(res.data.url);
      void queryClient.invalidateQueries({ queryKey: ['me', 'billing'] });
      void queryClient.invalidateQueries({ queryKey: ['me', 'entitlements', 'plus'] });
    } catch {
      playHaptic('Error');
      Toast.show(
        t('billing.portal_error', 'Impossible d’ouvrir le portail de facturation.'),
        'error'
      );
    } finally {
      setOpeningPortal(false);
    }
  };

  const txTypeLabel = (type: string) => {
    switch (transactionTypeKey(type)) {
      case 'topup':
        return t('billing.tx_topup', 'Recharge portefeuille');
      case 'unlock':
        return t('billing.tx_unlock', 'Déblocage d’article');
      case 'refund':
        return t('billing.tx_refund', 'Remboursement');
      default:
        return type;
    }
  };

  const topOffset = insets.top + 60;

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <CustomSubHeader
        title={t('billing.title', 'Abonnements & Portefeuille')}
        subtitle={t('billing.subtitle', 'Publications, solde et Qoe Plus')}
      />

      <View
        style={[styles.tabsWrap, { paddingTop: topOffset, backgroundColor: palette.background }]}
      >
        <NativeStickyTabs
          items={tabs}
          value={tab}
          onChange={(next) => {
            playHaptic('Selection');
            setTab(next);
          }}
        />
      </View>

      <NativeScreen
        scroll
        edges={['bottom']}
        padded
        contentContainerStyle={styles.content}
        scrollProps={{ keyboardShouldPersistTaps: 'handled' }}
      >
        {tab === 'subscriptions' ? (
          subscriptionsQuery.isPending ? (
            <NativeLoadingState label={t('common.loading', 'Chargement...')} />
          ) : subscriptionsQuery.isError ? (
            <NativeErrorState
              message={t('billing.subs_error', 'Impossible de charger vos abonnements.')}
              onRetry={() => void subscriptionsQuery.refetch()}
              retryLabel={t('common.retry', 'Réessayer')}
            />
          ) : subscriptions.length === 0 ? (
            <NativeEmptyState
              icon={<Mail size={28} color={palette.primary} strokeWidth={1.85} />}
              title={t('billing.subs_empty_title', 'Aucun abonnement')}
              message={t(
                'billing.subs_empty_desc',
                'Abonnez-vous à une publication ou newsletter pour gérer sa fréquence ici.'
              )}
            />
          ) : (
            <View style={styles.section}>
              <NativeText variant="footnote" tone="secondary">
                {t(
                  'billing.subs_intro',
                  'Activez ou mettez en pause l’envoi des articles par e-mail pour chaque publication suivie.'
                )}
              </NativeText>
              {subscriptions.map((sub) => (
                <NativeCard key={sub.id} variant="outlined" padding="md" style={styles.subCard}>
                  <View style={styles.subHeader}>
                    <NativeAvatar
                      user={{
                        id: sub.publisher.id,
                        name: sub.publisher.name,
                        username: sub.publisher.slug,
                        logoUrl: sub.publisher.logoUrl,
                        type: sub.publisher.type,
                      }}
                      size="md"
                      shape="squircle"
                    />
                    <View style={styles.subMeta}>
                      <View style={styles.subTitleRow}>
                        <NativeText
                          variant="bodyStrong"
                          numberOfLines={1}
                          style={styles.flexShrink}
                        >
                          {sub.publisher.name}
                        </NativeText>
                        <NativeBadge
                          label={
                            sub.isPremium
                              ? t('billing.badge_premium', 'Premium')
                              : sub.isActive
                                ? t('billing.badge_active', 'Actif')
                                : t('billing.badge_paused', 'En pause')
                          }
                          tone={sub.isPremium ? 'brand' : sub.isActive ? 'success' : 'neutral'}
                          size="sm"
                        />
                      </View>
                      <NativeText variant="caption" tone="secondary" numberOfLines={1}>
                        {sub.email}
                      </NativeText>
                      {sub.createdAt ? (
                        <NativeText variant="micro" tone="tertiary">
                          {t('billing.sub_since', 'Depuis le {date}', {
                            date: formatBillingDate(sub.createdAt),
                          })}
                        </NativeText>
                      ) : null}
                    </View>
                  </View>

                  <View style={[styles.divider, { backgroundColor: palette.border }]} />

                  <NativeToggleRow
                    label={t('billing.sub_receive_articles', 'Recevoir les articles par e-mail')}
                    description={
                      sub.receiveArticles
                        ? t('billing.sub_freq_active', 'Fréquence normale')
                        : t('billing.sub_freq_paused', 'Digest & envois suspendus')
                    }
                    value={sub.receiveArticles}
                    disabled={pendingSubId === sub.id}
                    onValueChange={(next) => void handleToggleReceiveArticles(sub, next)}
                  />

                  <View style={styles.subActions}>
                    <NativeButton
                      label={t('billing.unsubscribe', 'Se désabonner')}
                      variant="ghost"
                      size="sm"
                      icon={<Trash2 size={16} color={palette.destructive} strokeWidth={1.85} />}
                      textStyle={{ color: palette.destructive }}
                      onPress={() => {
                        playHaptic('Light');
                        setConfirmUnsub(sub);
                      }}
                      accessibilityLabel={t(
                        'billing.unsubscribe_named',
                        'Se désabonner de {name}',
                        {
                          name: sub.publisher.name,
                        }
                      )}
                    />
                  </View>
                </NativeCard>
              ))}
            </View>
          )
        ) : null}

        {tab === 'wallet' ? (
          billingQuery.isPending ? (
            <NativeLoadingState label={t('common.loading', 'Chargement...')} />
          ) : billingQuery.isError ? (
            <NativeErrorState
              message={t('billing.wallet_error', 'Impossible de charger votre portefeuille.')}
              onRetry={() => void billingQuery.refetch()}
              retryLabel={t('common.retry', 'Réessayer')}
            />
          ) : (
            <View style={styles.section}>
              <NativeCard
                variant="outlined"
                padding="lg"
                style={[styles.heroCard, { borderColor: palette.borderStrong }]}
              >
                <View style={styles.heroTop}>
                  <View style={[styles.iconBadge, { backgroundColor: palette.primarySoft }]}>
                    <Wallet size={20} color={palette.primary} strokeWidth={2} />
                  </View>
                  <NativeBadge label={t('billing.wallet_label', 'Solde lecteur')} tone="neutral" />
                </View>
                <NativeText variant="display" tabularNums style={styles.balanceText}>
                  {formatCentsLocalized(billing?.walletBalanceCents ?? 0)}
                </NativeText>
                <View style={styles.kpiRow}>
                  <View style={styles.kpiItem}>
                    <NativeText variant="micro" tone="secondary">
                      {t('billing.kpi_credits', 'Crédits')}
                    </NativeText>
                    <NativeText variant="callout" tone="success" tabularNums>
                      {summary.creditsCount}
                    </NativeText>
                  </View>
                  <View style={[styles.kpiDivider, { backgroundColor: palette.border }]} />
                  <View style={styles.kpiItem}>
                    <NativeText variant="micro" tone="secondary">
                      {t('billing.kpi_debits', 'Débits')}
                    </NativeText>
                    <NativeText variant="callout" tabularNums>
                      {summary.debitsCount}
                    </NativeText>
                  </View>
                  <View style={[styles.kpiDivider, { backgroundColor: palette.border }]} />
                  <View style={styles.kpiItem}>
                    <NativeText variant="micro" tone="secondary">
                      {t('billing.kpi_paid_subs', 'Actifs')}
                    </NativeText>
                    <NativeText variant="callout" tabularNums>
                      {billing?.subscriptions?.length ?? 0}
                    </NativeText>
                  </View>
                </View>
                <NativeButton
                  label={t('billing.open_portal', 'Factures & portail Stripe')}
                  variant="secondary"
                  size="md"
                  fullWidth
                  loading={openingPortal}
                  icon={<ExternalLink size={16} color={palette.text} strokeWidth={1.85} />}
                  onPress={() => void handleOpenPortal()}
                />
              </NativeCard>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterRow}
              >
                <NativeFilterChip
                  label={t('billing.filter_all', 'Toutes')}
                  count={summary.totalCount}
                  selected={txFilter === 'all'}
                  onPress={() => {
                    playHaptic('Selection');
                    setTxFilter('all');
                  }}
                />
                <NativeFilterChip
                  label={t('billing.filter_credits', 'Crédits')}
                  count={summary.creditsCount}
                  selected={txFilter === 'credits'}
                  onPress={() => {
                    playHaptic('Selection');
                    setTxFilter('credits');
                  }}
                />
                <NativeFilterChip
                  label={t('billing.filter_debits', 'Débits')}
                  count={summary.debitsCount}
                  selected={txFilter === 'debits'}
                  onPress={() => {
                    playHaptic('Selection');
                    setTxFilter('debits');
                  }}
                />
              </ScrollView>

              {filteredTx.length === 0 ? (
                <NativeEmptyState
                  compact
                  icon={<Receipt size={26} color={palette.textSecondary} strokeWidth={1.85} />}
                  message={t('billing.tx_empty', 'Aucune transaction pour ce filtre.')}
                />
              ) : (
                <NativeCard variant="outlined" padding="none">
                  {filteredTx.map((tx, index) => {
                    const { label, isCredit } = formatSignedCents(tx.amountCents);
                    return (
                      <View key={tx.id}>
                        {index > 0 ? (
                          <View style={[styles.divider, { backgroundColor: palette.border }]} />
                        ) : null}
                        <View style={styles.txRow}>
                          <View
                            style={[
                              styles.txIcon,
                              {
                                backgroundColor: isCredit
                                  ? palette.surfaceElevated
                                  : palette.backgroundElement,
                              },
                            ]}
                          >
                            {isCredit ? (
                              <ArrowDownLeft size={16} color={palette.success} strokeWidth={2} />
                            ) : (
                              <ArrowUpRight
                                size={16}
                                color={palette.textSecondary}
                                strokeWidth={2}
                              />
                            )}
                          </View>
                          <View style={styles.txBody}>
                            <NativeText variant="bodyStrong" numberOfLines={1}>
                              {txTypeLabel(tx.type)}
                            </NativeText>
                            <NativeText variant="caption" tone="secondary">
                              {formatBillingDate(tx.createdAt)}
                            </NativeText>
                          </View>
                          <NativeText
                            variant="callout"
                            tone={isCredit ? 'success' : 'default'}
                            tabularNums
                          >
                            {label}
                          </NativeText>
                        </View>
                      </View>
                    );
                  })}
                </NativeCard>
              )}

              {(billing?.subscriptions?.length ?? 0) > 0 ? (
                <View style={styles.paidSubsWrap}>
                  <NativeText variant="overline" tone="secondary">
                    {t('billing.paid_subs_title', 'ABONNEMENTS PAYANTS')}
                  </NativeText>
                  <NativeCard variant="outlined" padding="none">
                    {billing?.subscriptions.map((sub, index) => (
                      <View key={sub.id}>
                        {index > 0 ? (
                          <View style={[styles.divider, { backgroundColor: palette.border }]} />
                        ) : null}
                        <View style={styles.txRow}>
                          <NativeAvatar
                            user={{
                              name: sub.publisher?.name ?? 'Qoe',
                              username: sub.publisher?.slug,
                              logoUrl: sub.publisher?.logoUrl,
                              type: 'MEDIA',
                            }}
                            size="sm"
                            shape="squircle"
                          />
                          <View style={styles.txBody}>
                            <NativeText variant="bodyStrong" numberOfLines={1}>
                              {sub.publisher?.name ?? t('billing.publication', 'Publication')}
                            </NativeText>
                            <NativeText variant="caption" tone="secondary" numberOfLines={1}>
                              {sub.publisher?.slug ? `@${sub.publisher.slug}` : ''}
                            </NativeText>
                          </View>
                          <NativeBadge label={t('billing.badge_premium', 'Premium')} tone="brand" />
                        </View>
                      </View>
                    ))}
                  </NativeCard>
                </View>
              ) : null}
            </View>
          )
        ) : null}

        {tab === 'plus' ? (
          <View style={styles.section}>
            <NativeCard
              variant="outlined"
              padding="lg"
              style={[styles.heroCard, { borderColor: palette.primary }]}
            >
              <View style={styles.heroTop}>
                <View style={[styles.iconBadge, { backgroundColor: palette.primarySoft }]}>
                  <Sparkles size={20} color={palette.primary} strokeWidth={2} />
                </View>
                <NativeBadge
                  label={
                    plusQuery.isPending
                      ? t('common.loading', 'Chargement...')
                      : isPlus
                        ? t('billing.plus_status_active', 'Qoe Plus actif')
                        : t('billing.plus_status_free', 'Offre gratuite')
                  }
                  tone={isPlus ? 'success' : 'brand'}
                  size="md"
                />
              </View>
              <NativeText variant="title">Qoe Plus</NativeText>
              <NativeText variant="footnote" tone="secondary">
                {isPlus
                  ? t(
                      'billing.plus_desc_active',
                      'Votre abonnement est actif. Gérez votre moyen de paiement et vos factures depuis le portail Stripe.'
                    )
                  : t(
                      'billing.plus_desc_free',
                      'Soutenez une plateforme indépendante et débloquez les outils de lecture avancés sur web et mobile.'
                    )}
              </NativeText>

              <View style={styles.benefitList}>
                {[
                  {
                    icon: BookOpen,
                    text: t('billing.benefit_ebooks', 'Imports EPUB illimités & export hors-ligne'),
                  },
                  {
                    icon: Headphones,
                    text: t('billing.benefit_tts', 'Lecture vocale des longs articles'),
                  },
                  {
                    icon: Palette,
                    text: t('billing.benefit_themes', 'Thèmes éditoriaux et confort de lecture'),
                  },
                  {
                    icon: CreditCard,
                    text: t(
                      'billing.benefit_cancel',
                      'Facturation mensuelle ou annuelle sans engagement'
                    ),
                  },
                ].map((benefit) => {
                  const Icon = benefit.icon;
                  return (
                    <View key={benefit.text} style={styles.benefitRow}>
                      <View style={[styles.benefitCheck, { backgroundColor: palette.primarySoft }]}>
                        <Icon size={15} color={palette.primary} strokeWidth={2} />
                      </View>
                      <NativeText variant="footnote" style={styles.flexShrink}>
                        {benefit.text}
                      </NativeText>
                      <Check size={16} color={palette.success} strokeWidth={2.2} />
                    </View>
                  );
                })}
              </View>

              {isPlus ? (
                <NativeButton
                  label={t('billing.manage_plus', 'Gérer mon abonnement')}
                  variant="secondary"
                  size="lg"
                  fullWidth
                  loading={openingPortal}
                  icon={<ExternalLink size={16} color={palette.text} strokeWidth={1.85} />}
                  onPress={() => void handleOpenPortal()}
                />
              ) : (
                <View style={styles.plusCtas}>
                  <NativeButton
                    label={t('billing.subscribe_plus', 'Passer à Qoe Plus')}
                    variant="primary"
                    size="lg"
                    fullWidth
                    loading={openingCheckout}
                    icon={<Sparkles size={16} color={palette.onPrimary} strokeWidth={2} />}
                    onPress={() => void handleStartPlusCheckout()}
                  />
                  <NativeButton
                    label={t('billing.open_portal_short', 'Déjà abonné ? Portail facturation')}
                    variant="ghost"
                    size="sm"
                    loading={openingPortal}
                    onPress={() => void handleOpenPortal()}
                  />
                </View>
              )}
            </NativeCard>
          </View>
        ) : null}
      </NativeScreen>

      <NativeSheet
        visible={confirmUnsub !== null}
        onClose={() => setConfirmUnsub(null)}
        title={t('billing.unsub_confirm_title', 'Se désabonner ?')}
        subtitle={confirmUnsub?.publisher.name}
        showCancel
        cancelLabel={t('common.cancel', 'Annuler')}
        bottomInset={insets.bottom}
        groups={[
          {
            items: [
              {
                key: 'confirm-unsub',
                label: unsubscribing
                  ? t('billing.unsubscribing', 'Désabonnement…')
                  : t('billing.unsub_confirm_cta', 'Confirmer le désabonnement'),
                description: t(
                  'billing.unsub_confirm_desc',
                  'Vous ne recevrez plus les e-mails de cette publication.'
                ),
                icon: Trash2,
                destructive: true,
                disabled: unsubscribing,
                onPress: () => void handleConfirmUnsubscribe(),
              },
            ],
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  tabsWrap: {
    zIndex: 10,
  },
  content: {
    paddingTop: Spacing.three,
    paddingBottom: Spacing.xl,
  },
  section: {
    gap: Spacing.three,
  },
  subCard: {
    gap: Spacing.two,
  },
  subHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  subMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  subTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  subActions: {
    alignItems: 'flex-end',
  },
  flexShrink: {
    flex: 1,
    minWidth: 0,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  heroCard: {
    gap: Spacing.three,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconBadge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  balanceText: {
    marginTop: 2,
  },
  kpiRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.one,
  },
  kpiItem: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  kpiDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
  },
  filterRow: {
    gap: Spacing.two,
    paddingVertical: 2,
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + 2,
  },
  txIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  txBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  paidSubsWrap: {
    gap: Spacing.two,
  },
  benefitList: {
    gap: Spacing.two,
  },
  benefitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  benefitCheck: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusCtas: {
    gap: Spacing.one,
  },
});
