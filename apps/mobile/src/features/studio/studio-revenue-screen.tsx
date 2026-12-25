// =====================================================================
// 💰 StudioRevenueScreen — revenus & versements (mobile)
// =====================================================================
// Endpoints du studio web :
//  - GET /v1/billing/creator/earnings?publisherId=
//  - GET /v1/billing/connect/status?publisherId=
//  - POST /v1/billing/connect?publisherId= (onboarding Stripe Connect)
//  - GET /v1/billing/tiers?publisherId= (formules publiques)
//  - POST /v1/billing/portal (portail de facturation lecteur)
// Les URLs Stripe s'ouvrent dans le navigateur (jamais de paiement in-app).
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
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
  NativeScreen,
  NativeText,
  NativeTextField,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';
import { formatDate } from '@qoe/formatters';

function formatEuro(cents: number, currency = 'EUR'): string {
  const value = Number.isFinite(cents) ? cents / 100 : 0;
  const code = currency && currency.length === 3 ? currency.toUpperCase() : 'EUR';
  return `${value.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} ${code}`;
}

function formatDay(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return formatDate(date, { day: 'numeric', month: 'short', year: 'numeric' });
}

function StudioShell({ children }: { children: ReactNode }) {
  const { palette } = useNativeTheme();
  return (
    <View style={{ flex: 1, backgroundColor: palette.background }}>
      <CustomSubHeader
        title={t('studio.revenue_title', 'Revenus & versements')}
        subtitle={t('studio.revenue_subtitle', 'Gains, Stripe et formules')}
      />
      <NativeScreen
        scroll
        edges={['bottom']}
        padded
        contentContainerStyle={{ paddingTop: 115, paddingBottom: 64, gap: Spacing.md }}
      >
        {children}
      </NativeScreen>
    </View>
  );
}

function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  const { palette } = useNativeTheme();
  return (
    <NativeCard padding="md" style={styles.statCard}>
      <NativeText variant="caption" tone="secondary">
        {label}
      </NativeText>
      <NativeText variant="title" color={palette.text}>
        {value}
      </NativeText>
      {hint ? (
        <NativeText variant="caption" tone="tertiary">
          {hint}
        </NativeText>
      ) : null}
    </NativeCard>
  );
}

function RevenueContent({ publisherId }: { publisherId: string }) {
  const queryClient = useQueryClient();
  const { palette } = useNativeTheme();
  const [busy, setBusy] = useState<'connect' | 'portal' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [tierFormOpen, setTierFormOpen] = useState(false);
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
      await queryClient.invalidateQueries({
        queryKey: ['studio', 'revenue', 'connect', publisherId],
      });
      await queryClient.invalidateQueries({
        queryKey: ['studio', 'revenue', 'earnings', publisherId],
      });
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

  const openExternal = (url: string) => {
    void WebBrowser.openBrowserAsync(url);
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

          <View style={styles.statGrid}>
            <StatCard
              label={t('studio.revenue_total', 'Gains nets totaux')}
              value={formatEuro(earnings.totalEarnedCents, earnings.currency)}
            />
            <StatCard
              label={t('studio.revenue_available', 'Disponible')}
              value={formatEuro(earnings.availableCents, earnings.currency)}
            />
            <StatCard
              label={t('studio.revenue_pending', 'En attente')}
              value={formatEuro(earnings.pendingBalanceCents, earnings.currency)}
            />
            <StatCard
              label={t('studio.revenue_wallet', 'Portefeuille')}
              value={formatEuro(earnings.walletBalanceCents, earnings.currency)}
            />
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
              onPress={() => openExternal(earnings.stripeDashboardUrl)}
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
                  label={formatEuro(payout.amountCents, payout.currency)}
                  description={formatDay(payout.arrivalDate)}
                  right={<NativeBadge label={payout.status} tone="outline" />}
                  accessibilityLabel={`${formatEuro(payout.amountCents, payout.currency)} ${formatDay(payout.arrivalDate)}`}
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
                    label={formatEuro(refund.amountCents, earnings.currency)}
                    description={[formatDay(refund.createdAt), refund.reason, refund.source]
                      .filter(Boolean)
                      .join(' · ')}
                    accessibilityLabel={formatEuro(refund.amountCents, earnings.currency)}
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
                    label={formatEuro(dispute.amountCents, dispute.currency || earnings.currency)}
                    description={[
                      formatDay(dispute.openedAt),
                      dispute.reason,
                      dispute.status,
                      dispute.evidenceDueBy
                        ? t('studio.revenue_evidence_due', 'Pieces avant le {date}', {
                            date: formatDay(dispute.evidenceDueBy),
                          })
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    accessibilityLabel={formatEuro(
                      dispute.amountCents,
                      dispute.currency || earnings.currency
                    )}
                  />
                  {index < list.length - 1 ? <NativeListSeparator /> : null}
                </View>
              ))}
            </NativeListSection>
          ) : null}
        </>
      )}

      <NativeCard variant="outlined" padding="md" style={styles.card}>
        <NativeText variant="heading">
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
          <View style={{ paddingVertical: Spacing.md }}>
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
                    monthly: formatEuro(tier.monthlyPriceCents),
                    yearly: tier.yearlyPriceCents != null ? formatEuro(tier.yearlyPriceCents) : '—',
                  }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
                right={
                  <NativeText variant="body" color={palette.text}>
                    {formatEuro(tier.monthlyPriceCents)}
                  </NativeText>
                }
                accessibilityLabel={tier.name}
              />
              {index < tiers.length - 1 ? <NativeListSeparator /> : null}
            </View>
          ))
        )}
      </NativeListSection>

      <NativeCard variant="outlined" padding="md" style={styles.card}>
        <NativeText variant="heading">
          {t('studio.revenue_tier_new_title', 'Nouvelle formule')}
        </NativeText>
        {tierFormOpen ? (
          <>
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
            <View style={styles.actionsRow}>
              <NativeButton
                label={t('studio.revenue_tier_create', 'Créer la formule')}
                onPress={() => void createTier()}
                loading={creatingTier}
                fullWidth
              />
              <NativeButton
                label={t('studio.cancel', 'Annuler')}
                variant="ghost"
                disabled={creatingTier}
                onPress={() => {
                  resetTierForm();
                  setTierFormOpen(false);
                }}
                fullWidth
              />
            </View>
          </>
        ) : (
          <NativeButton
            label={t('studio.revenue_tier_new', 'Créer une formule')}
            variant="outline"
            onPress={() => setTierFormOpen(true)}
            fullWidth
          />
        )}
      </NativeCard>

      <NativeCard variant="outlined" padding="md" style={styles.card}>
        <NativeText variant="heading">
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

      <NativeInlineMessage
        message={t(
          'studio.revenue_footnote',
          'Les paiements et l’onboarding Stripe s’ouvrent dans le navigateur. Les formules créées ici utilisent la configuration Stripe de la plateforme.'
        )}
      />
    </>
  );
}

export function StudioRevenueScreen() {
  const { palette } = useNativeTheme();
  const { publisherId, isCreator, isLoading, refetch } = useStudioWorkspace();
  const allowed = Boolean(publisherId) && isCreator;

  return (
    <StudioShell>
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
          icon={<NativeText color={palette.textSecondary}>◌</NativeText>}
          title={t('studio.restricted_title', 'Espace auteur')}
          message={t(
            'studio.restricted_message',
            'Le studio est réservé aux comptes créateurs et administrateurs.'
          )}
        />
      ) : null}
      {allowed && publisherId ? <RevenueContent publisherId={publisherId} /> : null}
    </StudioShell>
  );
}

const styles = StyleSheet.create({
  statGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  statCard: {
    flexBasis: '47%',
    flexGrow: 1,
    gap: Spacing.xs,
  },
  card: {
    gap: Spacing.sm,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
});
