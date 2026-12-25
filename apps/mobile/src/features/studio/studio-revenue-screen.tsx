// =====================================================================
// 💰 StudioRevenueScreen — revenus & versements (v2)
// =====================================================================
// GET /v1/billing/creator/earnings · /connect/status · /tiers
// POST /v1/billing/connect · /billing/portal · /billing/tiers
// Synthèse `creatorSurface`/`creatorBorder` en `tabular-nums`, formules
// créées dans une `NativeSheet`, formatage monétaire/dates localisé.
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import { ExternalLink, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatStudioCurrency, formatStudioDay } from './studio-format';
import { StudioScreenShell } from './studio-shell';
import { LiquidElasticButton } from '@/components/liquid-tab-bar/LiquidElasticButton';
import {
  NATIVE_RADII,
  NativeBadge,
  NativeButton,
  NativeCard,
  NativeEmptyState,
  NativeErrorState,
  NativeInlineMessage,
  NativeListRow,
  NativeListSection,
  NativeListSeparator,
  NativeLoadingState,
  NativeSheet,
  NativeText,
  NativeTextField,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

function RevenueContent({
  publisherId,
  tierFormOpen,
  setTierFormOpen,
}: {
  publisherId: string;
  tierFormOpen: boolean;
  setTierFormOpen: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState<'connect' | 'portal' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [tierName, setTierName] = useState('');
  const [tierDescription, setTierDescription] = useState('');
  const [tierMonthly, setTierMonthly] = useState('');
  const [tierYearly, setTierYearly] = useState('');
  const [tierError, setTierError] = useState<string | null>(null);
  const [creatingTier, setCreatingTier] = useState(false);

  const resetTierForm = () => {
    setTierName('');
    setTierDescription('');
    setTierMonthly('');
    setTierYearly('');
    setTierError(null);
  };

  const parseEurosToCents = (value: string): number | null => {
    const normalized = value.trim().replace(',', '.');
    if (!normalized) return null;
    const amount = Number(normalized);
    if (!Number.isFinite(amount) || amount <= 0) return null;
    return Math.round(amount * 100);
  };

  const createTier = async () => {
    if (creatingTier) return;
    if (!tierName.trim()) {
      setTierError(t('studio.revenue_tier_name_required', 'Le nom de la formule est requis.'));
      return;
    }
    const monthlyPriceCents = parseEurosToCents(tierMonthly);
    if (monthlyPriceCents == null) {
      setTierError(
        t('studio.revenue_tier_monthly_invalid', 'Indiquez un prix mensuel valide en euros.')
      );
      return;
    }
    const yearlyRaw = tierYearly.trim();
    const yearlyPriceCents = yearlyRaw ? parseEurosToCents(yearlyRaw) : null;
    if (yearlyRaw && yearlyPriceCents == null) {
      setTierError(
        t('studio.revenue_tier_yearly_invalid', 'Le prix annuel doit être un montant valide.')
      );
      return;
    }
    setCreatingTier(true);
    setTierError(null);
    try {
      const res = await apiClient.createBillingTier({
        publisherId,
        name: tierName.trim(),
        description: tierDescription.trim() || undefined,
        monthlyPriceCents,
        yearlyPriceCents,
      });
      if (!res.ok) throw new Error(res.error);
      playHaptic('Success');
      await queryClient.invalidateQueries({
        queryKey: ['studio', 'revenue', 'tiers', publisherId],
      });
      Toast.show(t('studio.revenue_tier_created', 'Formule créée.'), 'success');
      resetTierForm();
      setTierFormOpen(false);
    } catch (err) {
      setTierError(
        err instanceof Error
          ? err.message
          : t('studio.revenue_tier_create_error', 'Création de la formule impossible.')
      );
    } finally {
      setCreatingTier(false);
    }
  };

  const earningsQuery = useQuery({
    queryKey: ['studio', 'revenue', 'earnings', publisherId],
    queryFn: async () => {
      const res = await apiClient.getCreatorEarnings(publisherId);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  const connectQuery = useQuery({
    queryKey: ['studio', 'revenue', 'connect', publisherId],
    queryFn: async () => {
      const res = await apiClient.getStripeConnectStatus(publisherId);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  const tiersQuery = useQuery({
    queryKey: ['studio', 'revenue', 'tiers', publisherId],
    queryFn: async () => {
      const res = await apiClient.getBillingTiers(publisherId);
      if (!res.ok) throw new Error(res.error);
      return res.data.tiers ?? [];
    },
  });

  const configureConnect = async () => {
    if (busy) return;
    setBusy('connect');
    setActionError(null);
    const res = await apiClient.startStripeConnect(publisherId);
    setBusy(null);
    if (!res.ok) {
      setActionError(res.error);
      return;
    }
    if (res.data.url) {
      await WebBrowser.openBrowserAsync(res.data.url);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['studio', 'revenue', 'connect', publisherId] }),
        queryClient.invalidateQueries({ queryKey: ['studio', 'revenue', 'earnings', publisherId] }),
      ]);
    }
  };

  const openPortal = async () => {
    if (busy) return;
    setBusy('portal');
    setActionError(null);
    const res = await apiClient.openBillingPortal();
    setBusy(null);
    if (!res.ok) {
      setActionError(res.error);
      return;
    }
    if (res.data.url) {
      await WebBrowser.openBrowserAsync(res.data.url);
    } else {
      Toast.show(
        t('studio.revenue_portal_empty', 'Aucune session de facturation renvoyée.'),
        'error'
      );
    }
  };

  const earnings = earningsQuery.data;
  const connect = connectQuery.data;
  const tiers = tiersQuery.data ?? [];

  return (
    <>
      {actionError ? <NativeInlineMessage message={actionError} tone="danger" /> : null}

      {earningsQuery.isPending ? (
        <NativeLoadingState label={t('studio.revenue_loading', 'Chargement des revenus…')} />
      ) : earningsQuery.isError || !earnings ? (
        <NativeErrorState
          message={
            earningsQuery.error instanceof Error
              ? earningsQuery.error.message
              : t('studio.revenue_error', 'Impossible de charger les revenus.')
          }
          onRetry={() => void earningsQuery.refetch()}
          retryLabel={t('studio.retry', 'Réessayer')}
        />
      ) : (
        <>
          {earnings.payoutFreeze && !earnings.payoutFreeze.releasedAt ? (
            <NativeInlineMessage
              tone="danger"
              message={t('studio.revenue_freeze', 'Versements gelés : {reason}', {
                reason: earnings.payoutFreeze.reason || earnings.payoutFreeze.status,
              })}
            />
          ) : null}
          {earnings.stripeBalanceError ? (
            <NativeInlineMessage message={earnings.stripeBalanceError} tone="info" />
          ) : null}

          {/* Synthèse calme `creatorSurface` / `creatorBorder` */}
          <View
            style={[
              styles.kpiSurface,
              { backgroundColor: palette.creatorSurface, borderColor: palette.creatorBorder },
            ]}
          >
            <View style={styles.kpiRow}>
              <View style={styles.kpiCell}>
                <NativeText variant="caption" tone="secondary">
                  {t('studio.revenue_total', 'Gains nets totaux')}
                </NativeText>
                <NativeText variant="title" tabularNums>
                  {formatStudioCurrency(earnings.totalEarnedCents, earnings.currency)}
                </NativeText>
              </View>
              <View style={[styles.kpiDividerV, { backgroundColor: palette.creatorBorder }]} />
              <View style={styles.kpiCell}>
                <NativeText variant="caption" tone="secondary">
                  {t('studio.revenue_available', 'Disponible')}
                </NativeText>
                <NativeText variant="title" tabularNums>
                  {formatStudioCurrency(earnings.availableCents, earnings.currency)}
                </NativeText>
              </View>
            </View>
            <View style={[styles.kpiDividerH, { backgroundColor: palette.creatorBorder }]} />
            <View style={styles.kpiRow}>
              <View style={styles.kpiCell}>
                <NativeText variant="caption" tone="secondary">
                  {t('studio.revenue_pending', 'En attente')}
                </NativeText>
                <NativeText variant="title" tabularNums>
                  {formatStudioCurrency(earnings.pendingBalanceCents, earnings.currency)}
                </NativeText>
              </View>
              <View style={[styles.kpiDividerV, { backgroundColor: palette.creatorBorder }]} />
              <View style={styles.kpiCell}>
                <NativeText variant="caption" tone="secondary">
                  {t('studio.revenue_wallet', 'Portefeuille')}
                </NativeText>
                <NativeText variant="title" tabularNums>
                  {formatStudioCurrency(earnings.walletBalanceCents, earnings.currency)}
                </NativeText>
              </View>
            </View>
          </View>

          {earnings.payoutSchedule ? (
            <NativeInlineMessage
              message={t('studio.revenue_schedule', 'Calendrier des versements : {schedule}', {
                schedule: earnings.payoutSchedule,
              })}
            />
          ) : null}

          {earnings.stripeDashboardUrl ? (
            <NativeButton
              label={t('studio.revenue_stripe_dashboard', 'Ouvrir le tableau de bord Stripe')}
              variant="outline"
              iconRight={<ExternalLink size={15} color={palette.textSecondary} strokeWidth={2} />}
              onPress={() => void WebBrowser.openBrowserAsync(earnings.stripeDashboardUrl)}
              fullWidth
            />
          ) : null}

          <NativeListSection
            title={t('studio.revenue_payouts', 'Prochains versements')}
            footnote={
              (earnings.nextPayouts ?? []).length === 0
                ? t('studio.revenue_payouts_empty', 'Aucun versement programmé.')
                : undefined
            }
          >
            {(earnings.nextPayouts ?? []).map((payout, index, list) => (
              <View key={payout.id}>
                <NativeListRow
                  label={formatStudioCurrency(payout.amountCents, payout.currency)}
                  description={formatStudioDay(payout.arrivalDate)}
                  right={<NativeBadge label={payout.status} tone="outline" />}
                  accessibilityLabel={`${formatStudioCurrency(payout.amountCents, payout.currency)} ${formatStudioDay(payout.arrivalDate)}`}
                />
                {index < list.length - 1 ? <NativeListSeparator /> : null}
              </View>
            ))}
          </NativeListSection>

          {(earnings.refunds ?? []).length > 0 ? (
            <NativeListSection title={t('studio.revenue_refunds', 'Remboursements')}>
              {(earnings.refunds ?? []).map((refund, index, list) => (
                <View key={refund.id}>
                  <NativeListRow
                    label={formatStudioCurrency(refund.amountCents, earnings.currency)}
                    description={[formatStudioDay(refund.createdAt), refund.reason, refund.source]
                      .filter(Boolean)
                      .join(' · ')}
                  />
                  {index < list.length - 1 ? <NativeListSeparator /> : null}
                </View>
              ))}
            </NativeListSection>
          ) : null}

          {(earnings.disputes ?? []).length > 0 ? (
            <NativeListSection title={t('studio.revenue_disputes', 'Litiges')}>
              {(earnings.disputes ?? []).map((dispute, index, list) => (
                <View key={dispute.id}>
                  <NativeListRow
                    label={formatStudioCurrency(
                      dispute.amountCents,
                      dispute.currency || earnings.currency
                    )}
                    description={[
                      formatStudioDay(dispute.openedAt),
                      dispute.reason,
                      dispute.status,
                      dispute.evidenceDueBy
                        ? t('studio.revenue_evidence_due', 'Pièces avant le {date}', {
                            date: formatStudioDay(dispute.evidenceDueBy),
                          })
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  />
                  {index < list.length - 1 ? <NativeListSeparator /> : null}
                </View>
              ))}
            </NativeListSection>
          ) : null}
        </>
      )}

      <NativeCard variant="outlined" padding="md" style={styles.card}>
        <NativeText variant="subheading">
          {t('studio.revenue_connect_title', 'Versements Stripe Connect')}
        </NativeText>
        {connectQuery.isPending ? (
          <NativeLoadingState inline label={t('studio.loading', 'Chargement du studio…')} />
        ) : connectQuery.isError ? (
          <NativeInlineMessage
            tone="info"
            message={
              connectQuery.error instanceof Error
                ? connectQuery.error.message
                : t('studio.revenue_connect_error', 'État Stripe indisponible.')
            }
          />
        ) : connect ? (
          <>
            <View style={styles.badgeRow}>
              <NativeBadge
                label={
                  connect.connected
                    ? t('studio.revenue_connect_connected', 'Compte relié')
                    : t('studio.revenue_connect_not_connected', 'Non configuré')
                }
                tone={connect.connected ? 'success' : 'neutral'}
              />
              <NativeBadge
                label={
                  connect.payoutsEnabled
                    ? t('studio.revenue_payouts_enabled', 'Versements actifs')
                    : t('studio.revenue_payouts_disabled', 'Versements bloqués')
                }
                tone={connect.payoutsEnabled ? 'success' : 'warning'}
              />
              {!connect.configured ? (
                <NativeBadge
                  label={t('studio.revenue_stripe_unconfigured', 'Stripe non configuré')}
                  tone="danger"
                />
              ) : null}
            </View>
            {(connect.requirementsDue ?? []).length > 0 ? (
              <NativeText variant="footnote" tone="secondary">
                {t('studio.revenue_requirements', 'Informations demandées : {list}', {
                  list: (connect.requirementsDue ?? []).join(', '),
                })}
              </NativeText>
            ) : null}
            <NativeButton
              label={
                connect.connected && connect.payoutsEnabled
                  ? t('studio.revenue_connect_manage', 'Gérer les versements')
                  : connect.connected
                    ? t('studio.revenue_connect_resume', 'Reprendre la configuration')
                    : t('studio.revenue_connect_start', 'Configurer les versements')
              }
              onPress={() => void configureConnect()}
              loading={busy === 'connect'}
              disabled={Boolean(busy) || !connect.configured}
              fullWidth
            />
          </>
        ) : null}
      </NativeCard>

      <NativeListSection
        title={t('studio.revenue_tiers_title', 'Formules d’abonnement')}
        footnote={
          !tiersQuery.isPending && !tiersQuery.isError && tiers.length === 0
            ? t('studio.revenue_tiers_empty', 'Aucune formule configurée.')
            : undefined
        }
      >
        {tiersQuery.isPending ? (
          <View style={styles.padMd}>
            <NativeLoadingState inline label={t('studio.loading', 'Chargement du studio…')} />
          </View>
        ) : tiersQuery.isError ? (
          <NativeErrorState
            message={
              tiersQuery.error instanceof Error
                ? tiersQuery.error.message
                : t('studio.revenue_tiers_error', 'Impossible de charger les formules.')
            }
            onRetry={() => void tiersQuery.refetch()}
            retryLabel={t('studio.retry', 'Réessayer')}
          />
        ) : (
          tiers.map((tier, index) => (
            <View key={tier.id}>
              <NativeListRow
                label={tier.name}
                description={[
                  tier.description,
                  t('studio.revenue_tier_prices', '{monthly} / mois · {yearly} / an', {
                    monthly: formatStudioCurrency(tier.monthlyPriceCents),
                    yearly:
                      tier.yearlyPriceCents != null
                        ? formatStudioCurrency(tier.yearlyPriceCents)
                        : '—',
                  }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
                right={
                  <NativeText variant="body" color={palette.text} tabularNums>
                    {formatStudioCurrency(tier.monthlyPriceCents)}
                  </NativeText>
                }
              />
              {index < tiers.length - 1 ? <NativeListSeparator /> : null}
            </View>
          ))
        )}
      </NativeListSection>

      <NativeCard variant="outlined" padding="md" style={styles.card}>
        <NativeText variant="subheading">
          {t('studio.revenue_portal_title', 'Abonnement lecteur')}
        </NativeText>
        <NativeText variant="footnote" tone="secondary">
          {t(
            'studio.revenue_portal_desc',
            'Gérez votre abonnement Qoe (moyen de paiement, factures, résiliation) dans le portail de facturation sécurisé.'
          )}
        </NativeText>
        <NativeButton
          label={t('studio.revenue_portal_open', 'Ouvrir le portail de facturation')}
          variant="outline"
          onPress={() => void openPortal()}
          loading={busy === 'portal'}
          disabled={Boolean(busy)}
          fullWidth
        />
      </NativeCard>

      <NativeSheet
        visible={tierFormOpen}
        onClose={() => {
          if (!creatingTier) {
            resetTierForm();
            setTierFormOpen(false);
          }
        }}
        title={t('studio.revenue_tier_new_title', 'Nouvelle formule')}
        bottomInset={insets.bottom}
        cancelLabel={t('common.cancel', 'Annuler')}
        closeAccessibilityLabel={t('common.close', 'Fermer')}
      >
        <View style={styles.sheetForm}>
          {tierError ? <NativeInlineMessage message={tierError} tone="danger" /> : null}
          <NativeTextField
            label={t('studio.revenue_tier_name', 'Nom de la formule')}
            value={tierName}
            onChangeText={setTierName}
            placeholder={t('studio.revenue_tier_name_placeholder', 'Soutien, Membre, Pro…')}
            maxLength={80}
            editable={!creatingTier}
          />
          <NativeTextField
            label={t('studio.revenue_tier_description', 'Description (optionnelle)')}
            value={tierDescription}
            onChangeText={setTierDescription}
            placeholder={t(
              'studio.revenue_tier_description_placeholder',
              'Avantages de la formule'
            )}
            multiline
            maxLength={300}
            editable={!creatingTier}
          />
          <NativeTextField
            label={t('studio.revenue_tier_monthly', 'Prix mensuel (€)')}
            value={tierMonthly}
            onChangeText={setTierMonthly}
            placeholder={t('studio.revenue_tier_price_placeholder', '5')}
            keyboardType="decimal-pad"
            editable={!creatingTier}
          />
          <NativeTextField
            label={t('studio.revenue_tier_yearly', 'Prix annuel (€, optionnel)')}
            value={tierYearly}
            onChangeText={setTierYearly}
            placeholder={t('studio.revenue_tier_year_placeholder', '50')}
            keyboardType="decimal-pad"
            editable={!creatingTier}
          />
          <NativeButton
            label={t('studio.revenue_tier_create', 'Créer la formule')}
            onPress={() => void createTier()}
            loading={creatingTier}
            fullWidth
          />
        </View>
      </NativeSheet>
    </>
  );
}

export function StudioRevenueScreen() {
  const { palette } = useNativeTheme();
  const { publisherId, isCreator, isLoading, refetch } = useStudioWorkspace();
  const [tierFormOpen, setTierFormOpen] = useState(false);
  const allowed = Boolean(publisherId) && isCreator;

  return (
    <StudioScreenShell
      title={t('studio.revenue_title', 'Revenus')}
      subtitle={t('studio.revenue_subtitle', 'Gains, Stripe et formules')}
      headerRight={
        allowed ? (
          <LiquidElasticButton
            size={42}
            borderRadius={21}
            accessibilityLabel={t('studio.revenue_tier_new', 'Créer une formule')}
            onPress={() => {
              playHaptic('Light');
              setTierFormOpen(true);
            }}
            icon={<Plus size={20} color={palette.primary} strokeWidth={2.3} />}
          />
        ) : undefined
      }
    >
      {isLoading ? (
        <NativeLoadingState label={t('studio.loading', 'Chargement du studio…')} />
      ) : !publisherId ? (
        <NativeEmptyState
          title={t('studio.no_workspace_title', 'Aucune publication')}
          message={t(
            'studio.no_workspace_message',
            'Ce compte n’est rattaché à aucune publication. Impossible d’ouvrir le studio.'
          )}
          action={{
            label: t('studio.retry', 'Réessayer'),
            onPress: refetch,
            variant: 'secondary',
          }}
        />
      ) : !isCreator ? (
        <NativeEmptyState
          title={t('studio.restricted_title', 'Espace auteur')}
          message={t(
            'studio.restricted_message',
            'Le studio est réservé aux comptes créateurs et administrateurs.'
          )}
        />
      ) : null}
      {allowed && publisherId ? (
        <RevenueContent
          publisherId={publisherId}
          tierFormOpen={tierFormOpen}
          setTierFormOpen={setTierFormOpen}
        />
      ) : null}
    </StudioScreenShell>
  );
}

const styles = StyleSheet.create({
  kpiSurface: {
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  kpiRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  kpiCell: {
    flex: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 2,
  },
  kpiDividerV: {
    width: StyleSheet.hairlineWidth,
  },
  kpiDividerH: {
    height: StyleSheet.hairlineWidth,
  },
  card: {
    gap: Spacing.sm,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  padMd: {
    paddingVertical: Spacing.md,
  },
  sheetForm: {
    gap: Spacing.sm,
    paddingTop: 4,
  },
});
