// =====================================================================
// 🛡️ admin-data — couche de données de la console superadmin
// =====================================================================
// Go en primaire : GET /v1/admin/dashboard, GET /v1/admin/users,
// GET /v1/admin/users/{id}, widgets, config, oauth, api-applicants,
// deliveries (module Go `admin`, réservé superadmin côté API).
// =====================================================================

import { goFetch } from '@qoe/sdk/actions/utils/go-client';
import type {
  AbuseDecision,
  AbuseReasonCode,
  AbuseIncidentKind,
  AbuseIncidentStatus,
  AbuseAppealStatus,
  AbuseAppealOutcome,
  SupportKind,
  SupportStatus,
} from '@qoe/sdk';
import { readOr, type Read } from './read-result';
export interface AdminDashboardCounts {
  users: number;
  creators: number;
  articles: number;
  premiumSubscribers: number;
}

export interface AdminUser {
  id: string;
  name: string | null;
  email: string;
  username: string | null;
  role: string;
  isCertified: boolean;
  isShadowbanned: boolean;
  isSuspended: boolean;
  suspendReason: string | null;
  subdomain: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUserDetail {
  id: string;
  name: string | null;
  email: string;
  username: string | null;
  role: string;
  isCertified: boolean;
  isShadowbanned: boolean;
  isSuspended: boolean;
  suspendReason: string | null;
  logoUrl: string | null;
  publisherId: string | null;
  subdomain: string | null;
  publisherName: string | null;
  articlesCount: number;
  subscribersCount: number;
  walletTransactions: number;
  revenueCents: number;
  createdAt: string;
}

/** 📊 Compteurs globaux (page Overview). */
export async function getAdminDashboard(): Promise<AdminDashboardCounts> {
  return goFetch<AdminDashboardCounts>('/v1/admin/dashboard');
}

/** 👥 Liste des utilisateurs pour la table de modération. */
export async function getAdminUsers(): Promise<AdminUser[]> {
  return goFetch<AdminUser[]>('/v1/admin/users');
}

/** 🔍 Détail d'un utilisateur (page users/[id]). */
export async function getAdminUserDetail(id: string): Promise<AdminUserDetail | null> {
  try {
    return await goFetch<AdminUserDetail>(`/v1/admin/users/${encodeURIComponent(id)}`);
  } catch (err) {
    if ((err as { status?: number })?.status === 404) return null;
    throw err;
  }
}

// ── Pages auxiliaires ─────────────────────────────────────────────────────────

export interface AdminArticle {
  id: string;
  title: string;
  slug: string;
  published: boolean;
  isEditorPick: boolean;
  createdAt: string;
  authorName: string | null;
  authorEmail: string;
}

export interface AdminTrend {
  id: string;
  hashtag: string;
  count: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminPromo {
  id: string;
  title: string;
  description: string;
  ctaText: string | null;
  ctaUrl: string | null;
  imageUrl: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminWidgets {
  articles: AdminArticle[];
  trends: AdminTrend[];
  promos: AdminPromo[];
}

export interface SystemConfigItem {
  key: string;
  value: string;
  description: string | null;
  updatedAt: string;
}

export interface AdminOAuthClient {
  id: string;
  clientId: string;
  name: string;
  description: string | null;
  logoUrl: string | null;
  homepageUrl: string | null;
  redirectUris: string[];
  scopes: string[];
  clientType: string;
  status: string;
  createdAt: string;
  ownerName: string | null;
  ownerEmail: string;
  ownerUsername: string | null;
}

export interface AdminApiApplicant {
  id: string;
  name: string | null;
  email: string;
  subdomain: string | null;
  apiAccessStatus: string;
  apiGrants: string[];
  apiApplicationReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminApiModule {
  key: string;
  label: string;
  description: string;
  category: string;
  enabled: boolean;
}

export interface AdminDelivery {
  id: string;
  recipient: string;
  status: string;
  channel: string;
  attempts: number;
  provider: string | null;
  lastError: string | null;
  createdAt: string;
  notification: { type: string; articleTitle: string | null };
}

/** 🧩 Widgets & tendances (articles + tendances + promos). */
export async function getAdminWidgets(): Promise<AdminWidgets> {
  return goFetch<AdminWidgets>('/v1/admin/widgets');
}

/** 🚩 Config système (toutes ou filtrée par clés — page config / frontend / traductions). */
export async function getReservedIdentifiers(kind: 'username' | 'subdomain'): Promise<string[]> {
  const configs = await getSystemConfigs([`RESERVED_${kind.toUpperCase()}S`]);
  return (configs[0]?.value ?? '').split(/[\\n,\\r ]+/).filter(Boolean);
}

export async function getSystemConfigs(keys?: string[]): Promise<SystemConfigItem[]> {
  const qs = keys && keys.length > 0 ? `?keys=${encodeURIComponent(keys.join(','))}` : '';
  return goFetch<SystemConfigItem[]>(`/v1/admin/config${qs}`);
}

/** 🔐 Applications OAuth (audit + approbation). */
export async function getOAuthClients(): Promise<AdminOAuthClient[]> {
  return goFetch<AdminOAuthClient[]>('/v1/admin/oauth/clients');
}

/** 📩 Allowlist d'inscription (accès privé : emails invités, usage unique). */
export interface AllowlistEntry {
  email: string;
  note: string | null;
  invitedBy: string | null;
  usedAt: string | null;
  usedBy: string | null;
  createdAt: string;
}

export async function getAllowlist(): Promise<Read<AllowlistEntry[]>> {
  return readOr('la liste d’invitations', async () => {
    return await goFetch<AllowlistEntry[]>('/v1/admin/registrations/allowlist');
  });
}

/** 🛠️ Demandes d'accès API. */
export async function getApiApplicants(): Promise<AdminApiApplicant[]> {
  return goFetch<AdminApiApplicant[]>('/v1/admin/api-applicants');
}

/** 🧩 Registre des permissions d'accès API modulables (API entrante / sortante / OAuth). */
export async function getApiAccessModules(): Promise<AdminApiModule[]> {
  return goFetch<AdminApiModule[]>('/v1/admin/api-access/modules');
}

export interface ModerationReportItem {
  id: string;
  targetId: string;
  targetType: string;
  reason: string;
  details: string | null;
  status: string;
  actionTaken: string;
  createdAt: string;
  targetPreview: string | null;
  targetCount: number;
  reporter: {
    id: string;
    name: string | null;
    username: string | null;
    logoUrl: string | null;
  };
  /** Échéance de traitement (24 h) et état SLA dérivé. */
  dueAt?: string;
  slaState?: 'on_track' | 'due_soon' | 'breached' | 'closed';
}

/** 🛡️ File de modération : signalements (pending en premier) + badge pending. */
export async function getAdminReports(
  status?: string
): Promise<{ items: ModerationReportItem[]; pending: number }> {
  const qs = status && status !== 'all' ? `?status=${encodeURIComponent(status)}` : '';
  // `items` peut arriver en `null` (slice Go non initialisée) : on garantit ici
  // un tableau pour que les composants serveur ne crashent jamais sur `.filter`.
  const res = await goFetch<{ items: ModerationReportItem[]; pending: number }>(
    `/v1/admin/reports${qs}`
  );
  return { items: res.items ?? [], pending: res.pending ?? 0 };
}

/** 🛡️ File de revue anti-abus : dernier verdict non trivial par sujet
 * (fiche 06 §8). Miroir de AbuseDecision (Go) : jamais de sanction
 * automatique, clôture humaine tracée (allow = classé sans suite).
 * Vocabulaires typés depuis le généré (lot 4) : tout écart Go↔TS casse tsc. */
export interface AbuseDecisionItem {
  id: string;
  policy: string;
  version: string;
  subjectType: string;
  subjectId: string;
  result: AbuseDecision;
  reasonCodes: AbuseReasonCode[];
  decidedBy: 'auto' | 'human';
  deciderId: string | null;
  createdAt: string;
  recentFacts: number;
}

export async function getAdminAbuseDecisions(): Promise<
  Read<{
    items: AbuseDecisionItem[];
    total: number;
  }>
> {
  return readOr('la file anti-abus', async () => {
    const res = await goFetch<{ items: AbuseDecisionItem[]; total: number }>(
      '/v1/admin/abuse/decisions?limit=50'
    );
    return { items: res.items ?? [], total: res.total ?? 0 };
  });
}

/** ⚖️ Recours (tranche 6) : dossier + messages. Miroir de Appeal (Go). */
export interface AbuseAppealMessage {
  id: string;
  authorId: string;
  body: string;
  createdAt: string;
}

export interface AbuseAppealItem {
  id: string;
  subjectType: string;
  subjectId: string;
  decisionId: string | null;
  openedBy: string;
  status: AbuseAppealStatus;
  outcome: AbuseAppealOutcome | null;
  staffNote: string;
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
  /** Échéance de réponse (72 h) et état SLA dérivé. */
  dueAt?: string;
  slaState?: 'on_track' | 'due_soon' | 'breached' | 'closed';
  messages?: AbuseAppealMessage[];
}

export async function getAdminAbuseAppeals(): Promise<
  Read<{
    items: AbuseAppealItem[];
    total: number;
  }>
> {
  return readOr('les recours', async () => {
    const res = await goFetch<{ items: AbuseAppealItem[]; total: number }>(
      '/v1/admin/abuse/appeals?limit=50'
    );
    return { items: res.items ?? [], total: res.total ?? 0 };
  });
}

/** 🛡️ Incidents (attaques confirmées, dossier tenu par le staff). */
export interface AbuseIncidentItem {
  id: string;
  title: string;
  kind: AbuseIncidentKind;
  status: AbuseIncidentStatus;
  scope: string;
  impact: string;
  measures: string;
  openedBy: string;
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export async function getAdminAbuseIncidents(): Promise<
  Read<{
    items: AbuseIncidentItem[];
    total: number;
  }>
> {
  return readOr('les incidents anti-abus', async () => {
    const res = await goFetch<{ items: AbuseIncidentItem[]; total: number }>(
      '/v1/admin/abuse/incidents?limit=50'
    );
    return { items: res.items ?? [], total: res.total ?? 0 };
  });
}

/** 🎫 Support général (tranche 6) : dossier + messages. */
export interface SupportMessage {
  id: string;
  authorId: string;
  body: string;
  createdAt: string;
}

export interface SupportTicketItem {
  id: string;
  kind: SupportKind;
  subject: string;
  openedBy: string;
  status: SupportStatus;
  assignee: string | null;
  relatedType: string;
  relatedId: string;
  closedBy: string | null;
  closedAt: string | null;
  createdAt: string;
  messages?: SupportMessage[];
}

export async function getAdminSupportTickets(): Promise<
  Read<{
    items: SupportTicketItem[];
    total: number;
  }>
> {
  return readOr('la file support', async () => {
    const res = await goFetch<{ items: SupportTicketItem[]; total: number }>(
      '/v1/admin/support/tickets?limit=50'
    );
    return { items: res.items ?? [], total: res.total ?? 0 };
  });
}

export interface SupportMetrics {
  open: number;
  under_review: number;
  openByKind: Record<string, number>;
  unassignedOpen: number;
  oldestOpenAgeHours: number;
  avgCloseHours30d: number;
  closed30d: number;
}

export async function getAdminSupportMetrics(): Promise<SupportMetrics | null> {
  try {
    return await goFetch<SupportMetrics>('/v1/admin/support/metrics');
  } catch {
    return null;
  }
}

/** 📝 Articles d'aide gérables (tranche 6). */
export interface SupportArticleItem {
  id: string;
  slug: string;
  titleFr: string;
  titleEn: string;
  bodyFr: string;
  bodyEn: string;
  position: number;
  published: boolean;
  createdAt: string;
  updatedAt: string;
}

export async function getAdminSupportArticles(): Promise<
  Read<{
    items: SupportArticleItem[];
    total: number;
  }>
> {
  return readOr('les articles d’aide', async () => {
    const res = await goFetch<{ items: SupportArticleItem[]; total: number }>(
      '/v1/admin/support/articles?limit=100'
    );
    return { items: res.items ?? [], total: res.total ?? 0 };
  });
}

/** 💎 Octrois d'abonnements (intérim Stripe) : staff uniquement. */
export interface SubscriptionGrantItem {
  id: string;
  subjectType: 'user' | 'publisher';
  subjectId: string;
  plan: 'pro' | 'plus';
  startsAt: string;
  endsAt: string | null;
  grantedBy: string;
  note: string;
  createdAt: string;
  effective: boolean;
  source?: 'manual' | 'stripe';
}

export async function getAdminSubscriptionGrants(): Promise<
  Read<{
    items: SubscriptionGrantItem[];
    total: number;
  }>
> {
  return readOr('les octrois d’abonnement', async () => {
    const res = await goFetch<{ items: SubscriptionGrantItem[]; total: number }>(
      '/v1/admin/subscriptions/grants?limit=50'
    );
    return { items: res.items ?? [], total: res.total ?? 0 };
  });
}

export interface DisputeGrantProof {
  id: string;
  plan: 'pro' | 'plus';
  startsAt: string;
  endsAt: string | null;
  grantedBy: string;
  note: string;
  effective: boolean;
  source?: 'manual' | 'stripe';
}

export interface DisputeUsageProof {
  readingSessions: number;
  likes: number;
  bookmarks: number;
  highlights: number;
  lastActivityAt: string | null;
}

export interface StripeDisputeProof {
  accountEmail: string;
  accountCreatedAt: string | null;
  userId: string | null;
  stripeCustomerId: string;
  grants: DisputeGrantProof[];
  subscriptions: {
    publisherId: string;
    status: string;
    isActive: boolean;
    ltvCents: number;
  }[];
  usage: DisputeUsageProof;
  preparedAt: string;
}

export interface StripeDisputeItem {
  id: string;
  chargeId: string;
  customerId: string;
  userId: string | null;
  email: string;
  amountCents: number;
  currency: string;
  reason: string;
  status: string;
  openedAt: string;
  evidenceDueBy: string | null;
  resolvedAt: string | null;
  resolvedBy: string | null;
  resolutionNote: string;
  createdAt: string;
  updatedAt: string;
  proof: StripeDisputeProof | null;
}

/** ⚖️ Litiges Stripe (chargebacks) : suivi + dossier de preuve, jamais envoyé. */
export async function getAdminStripeDisputes(): Promise<
  Read<{
    items: StripeDisputeItem[];
    total: number;
  }>
> {
  return readOr('les litiges Stripe', async () => {
    const res = await goFetch<{ items?: StripeDisputeItem[] | null; total?: number }>(
      '/v1/admin/payments/disputes?limit=100'
    );
    const items = Array.isArray(res.items) ? res.items : [];
    return { items, total: typeof res.total === 'number' ? res.total : items.length };
  });
}

/** ⏸️ Abonné newsletter mis en pause automatiquement pour inactivité. */
export interface PausedSubscriberItem {
  id: string;
  email: string;
  publisherId: string;
  publisherName: string;
  pausedAt: string | null;
  inactivityReminderSentAt: string | null;
  lastActivityAt: string | null;
  confirmedAt: string | null;
  locale: string;
}

/** ⏸️ Abonnés newsletter en pause (inactivité) : liste et réactivation staff. */
export async function getAdminPausedSubscribers(): Promise<
  Read<{
    items: PausedSubscriberItem[];
    total: number;
  }>
> {
  return readOr('les abonnés en pause', async () => {
    const res = await goFetch<{ items?: PausedSubscriberItem[] | null; total?: number }>(
      '/v1/admin/subscribers/paused?limit=100'
    );
    const items = Array.isArray(res.items) ? res.items : [];
    return { items, total: typeof res.total === 'number' ? res.total : items.length };
  });
}

/** 💳 État des paiements Stripe (config, formules, abonnements, droits Stripe). */
export interface PaymentTierItem {
  id: string;
  name: string;
  publisherId: string;
  publisherName: string;
  monthlyPriceCents: number;
  yearlyPriceCents: number | null;
  stripePriceIdMonthly: string;
  stripePriceIdYearly: string;
}

export interface PaidSubscriptionItem {
  id: string;
  email: string;
  publisherId: string;
  publisherName: string;
  status: string;
  isActive: boolean;
  isPremium: boolean;
  ltvCents: number;
  stripeCustomerId: string;
  stripeSubscriptionId: string;
  tierId: string;
}

export interface StripeGrantItem {
  id: string;
  subjectType: 'user' | 'publisher';
  subjectId: string;
  plan: 'pro' | 'plus';
  startsAt: string;
  endsAt: string | null;
  note: string;
  effective: boolean;
}

export interface StripePaymentItem {
  id: string;
  invoiceId: string;
  chargeId: string;
  paymentIntentId: string;
  subscriptionId: string;
  customerId: string;
  email: string;
  publisherId: string;
  ownerId: string;
  readerUserId: string;
  tierId: string;
  amountCents: number;
  currency: string;
  feePercent: number;
  feeCents: number;
  netCents: number;
  refundedCents: number;
  disputedCents: number;
  reversedCents: number;
  refundableCents: number;
  status: string;
  paidAt: string;
}

export interface StripeRefundItem {
  id: string;
  paymentId: string;
  amountCents: number;
  feeCents: number;
  netCents: number;
  reason: string;
  source: string;
  createdBy: string;
  createdAt: string;
}

export interface CreatorPayoutFreezeItem {
  id: string;
  publisherId: string;
  publisherName: string;
  stripeAccountId: string;
  disputeId: string;
  status: string;
  reason: string;
  previousSchedule: string;
  error: string;
  frozenAt: string;
  releasedAt: string | null;
}

export interface PaymentsOverviewData {
  stripeConfigured: boolean;
  plusPriceConfigured: boolean;
  tiers: PaymentTierItem[];
  subscriptions: PaidSubscriptionItem[];
  grants: StripeGrantItem[];
  payments: StripePaymentItem[];
  refunds: StripeRefundItem[];
  payoutFreezes: CreatorPayoutFreezeItem[];
}

export async function getAdminPaymentsOverview(): Promise<Read<PaymentsOverviewData>> {
  return readOr('l’état des paiements Stripe', async () => {
    const res = await goFetch<Partial<PaymentsOverviewData>>('/v1/admin/payments/overview');
    return {
      stripeConfigured: res.stripeConfigured === true,
      plusPriceConfigured: res.plusPriceConfigured === true,
      tiers: Array.isArray(res.tiers) ? res.tiers : [],
      subscriptions: Array.isArray(res.subscriptions) ? res.subscriptions : [],
      grants: Array.isArray(res.grants) ? res.grants : [],
      payments: Array.isArray(res.payments) ? res.payments : [],
      refunds: Array.isArray(res.refunds) ? res.refunds : [],
      payoutFreezes: Array.isArray(res.payoutFreezes) ? res.payoutFreezes : [],
    };
  });
}

/** 📊 Métriques de santé anti-abus (fiche 06 §11). */
export interface AbuseMetrics {
  since: string;
  autoByResult: Record<string, number>;
  autoByReason: Record<string, number>;
  humanReviews: number;
  humanDismissed: number;
  humanByResult: Record<string, number>;
  dismissalRate: number;
  openQueue: number;
  topSubjects: { subjectType: string; subjectId: string; signals: number; lastResult: string }[];
}

export async function getAdminAbuseMetrics(): Promise<AbuseMetrics | null> {
  try {
    return await goFetch<AbuseMetrics>('/v1/admin/abuse/metrics?days=30');
  } catch {
    return null;
  }
}

/** 📬 Livraisons de notifications (compteurs + 50 dernières). */
export async function getAdminDeliveries(): Promise<{
  counts: Record<string, number>;
  total: number;
  deliveries: AdminDelivery[];
}> {
  return goFetch<{ counts: Record<string, number>; total: number; deliveries: AdminDelivery[] }>(
    '/v1/admin/deliveries'
  );
}

export interface OutboxChannelMetrics {
  channel: string;
  queued: number;
  sent: number;
  failed: number;
}

export interface OutboxHealthMetrics {
  queuedTotal: number;
  processingTotal: number;
  stuckProcessing: number;
  failedTotal: number;
  sent24h: number;
  failed24h: number;
  oldestQueuedSeconds: number;
  channels: OutboxChannelMetrics[];
  status: 'healthy' | 'degraded' | 'blocked';
}

/** 📮 Métriques fines de profondeur et de blocage de l'outbox (Lot D5). */
export async function getAdminOutboxMetrics(): Promise<OutboxHealthMetrics | null> {
  try {
    return await goFetch<OutboxHealthMetrics>('/v1/admin/outbox/metrics');
  } catch {
    // Aucune mesure ≠ flux sain : rendre des zéros avec `status: 'healthy'`
    // affichait une pastille verte pendant une panne d'API. L'écran dit
    // « indisponible » au lieu d'inventer un état.
    return null;
  }
}

export interface AdminAuditEntry {
  id: string;
  actorId: string;
  actorName: string | null;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

/** 🛡️ Journal d'audit superadmin (qui, quand, quoi — flag admin-audit-log). */
export async function getAdminAuditLog(limit = 100): Promise<AdminAuditEntry[]> {
  const data = await goFetch<{ items: AdminAuditEntry[] }>(`/v1/admin/audit-log?limit=${limit}`);
  return data.items ?? [];
}

// ── ⚖️ Contenu juridique ─────────────────────────────────────────────────────

export interface AdminLegalDocument {
  id: string;
  slug: string;
  category: string;
  audience: string;
  requiresAcceptance: boolean;
  isActive: boolean;
  sortOrder: number;
  versionsCount: number;
  draftsCount: number;
  acceptancesCount: number;
  publishedVersion?: string;
  publishedLocale?: string;
  publishedTitle?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminLegalVersion {
  id: string;
  documentId: string;
  documentSlug?: string;
  locale: string;
  version: string;
  title: string;
  summary: string;
  body?: string;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  changelog?: string;
  effectiveAt?: string;
  publishedAt?: string;
  archivedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminLegalAcceptance {
  id: string;
  documentId: string;
  documentSlug?: string;
  category?: string;
  versionId: string;
  version: string;
  locale: string;
  acceptedAt: string;
  source: string;
  method: string;
  ip?: string;
  userAgent?: string;
  userEmail?: string;
}

export interface AdminLegalStats {
  id: string;
  slug: string;
  requiresAcceptance: boolean;
  acceptances: number;
  acceptances30d: number;
  versionsCount: number;
}

/** ⚖️ Tous les documents juridiques (brouillons et inactifs inclus). */
export async function getAdminLegalDocuments(): Promise<AdminLegalDocument[]> {
  const data = await goFetch<{ items: AdminLegalDocument[] }>('/v1/admin/legal');
  return data.items ?? [];
}

/** 📚 Toutes les versions d'un document (drafts, publiées, archivées). */
export async function getAdminLegalVersions(documentId: string): Promise<AdminLegalVersion[]> {
  const data = await goFetch<{ items: AdminLegalVersion[] }>(
    `/v1/admin/legal/${encodeURIComponent(documentId)}/versions`
  );
  return data.items ?? [];
}

/** ✍️ Preuves de consentement (qui a accepté quelle version). */
export async function getAdminLegalAcceptances(
  slug?: string,
  limit = 100
): Promise<AdminLegalAcceptance[]> {
  const qs = new URLSearchParams();
  if (slug) qs.set('slug', slug);
  qs.set('limit', String(limit));
  const data = await goFetch<{ items: AdminLegalAcceptance[] }>(
    `/v1/admin/legal/acceptances?${qs.toString()}`
  );
  return data.items ?? [];
}

/** 📊 Volumétrie de consentement par document. */
export async function getAdminLegalStats(): Promise<AdminLegalStats[]> {
  const data = await goFetch<{ items: AdminLegalStats[] }>('/v1/admin/legal/stats');
  return data.items ?? [];
}

// ─── Conformité ──────────────────────────────────────────────────────

/** État de conformité d'un document (couverture, version publiée, angles morts). */
export interface ComplianceDocument {
  id: string;
  slug: string;
  category: string;
  audience: string;
  requiresAcceptance: boolean;
  isActive: boolean;
  publishedVersion: string;
  publishedLocales: number;
  distinctLocales: number;
  draftsCount: number;
  totalAcceptances: number;
  currentAcceptances: number;
  coveragePercent: number;
  lastPublishedAt?: string;
  lastAcceptedAt?: string;
  status: 'ok' | 'warning' | 'critical';
  issues: string[];
}

/** Échéance réglementaire suivie par la console. */
export interface ComplianceObligation {
  key: string;
  label: string;
  document: string;
  legal: string;
  cadenceDays: number;
  lastDone?: string;
  nextDue?: string;
  daysLeft?: number;
  status: 'ok' | 'soon' | 'overdue' | 'unknown';
}

/** Campagne d'information déclenchée par la publication d'une version. */
export interface LegalNotice {
  id: string;
  documentId: string;
  documentSlug: string;
  versionId: string;
  version: string;
  locale: string;
  title: string;
  changelog?: string;
  portalPath: string;
  createdAt?: string;
  deliveries: number;
  sent: number;
  failed: number;
}

/** Journal agrégé des choix de traceurs. */
export interface CookieConsentStats {
  total: number;
  last30d: number;
  distinctBrowsers: number;
  analyticsOptIn: number;
  analyticsOptOut: number;
  lastChoiceAt?: string;
}

/** Photographie de conformité complète. */
export interface ComplianceSnapshot {
  generatedAt: string;
  documents: ComplianceDocument[];
  obligations: ComplianceObligation[];
  notices: LegalNotice[];
  cookieConsent?: CookieConsentStats;
  eligibleUsers: number;
  creatorUsers: number;
  usersWithGaps: number;
  pendingAcceptances: number;
  summary: {
    score: number;
    critical: number;
    warning: number;
    documentsTracked: number;
    missingPublishers: number;
    overdueObligations: number;
  };
}

/** 🛡️ Photographie de conformité (couverture, publications manquantes, échéances). */
export async function getAdminLegalCompliance(): Promise<ComplianceSnapshot> {
  return goFetch<ComplianceSnapshot>('/v1/admin/legal/compliance');
}

/** 📣 Campagnes d'information légale (avec état d'envoi). */
export async function getAdminLegalNotices(limit = 20): Promise<LegalNotice[]> {
  const data = await goFetch<{ items: LegalNotice[] }>(`/v1/admin/legal/notices?limit=${limit}`);
  return data.items ?? [];
}

// ─── Registre signé des consentements ────────────────────────────────

/** Périmètre (rejoué à l'identique) d'un export du registre. */
export interface ConsentExportFilters {
  slug?: string;
  userId?: string;
  consentId?: string;
  from?: string;
  to?: string;
  maxRows?: number;
  includeCookieJournal?: boolean;
}

/** Une pièce du registre des exports, telle qu'elle est scellée. */
export interface ConsentExportRecord {
  id: string;
  seq: number;
  scope: 'full' | 'document' | 'user' | 'window';
  subject?: string;
  reason?: string;
  filters: ConsentExportFilters;
  generatedAt?: string;
  requestedBy?: string;
  requestedByEmail?: string;
  documentsCount: number;
  acceptancesCount: number;
  cookieRecordsCount: number;
  contentSha256: string;
  previousChain?: string;
  chainSha256: string;
  signature: string;
  keyId: string;
  algorithm: string;
}

/** Verdict du contrôle de chaîne des exports. */
export interface ConsentExportVerification {
  total: number;
  valid: number;
  broken: { exportId: string; seq: number; reason: string }[];
  headChain?: string;
  keyId?: string;
  checkedAt: string;
}

/** 🧾 Registre des exports signés (les plus récents d'abord). */
export async function getAdminConsentExports(limit = 25): Promise<Read<ConsentExportRecord[]>> {
  return readOr('le registre des exports signés', async () => {
    const data = await goFetch<{ items: ConsentExportRecord[] }>(
      `/v1/admin/legal/consent-exports?limit=${limit}`
    );
    return data.items ?? [];
  });
}

/** 🔐 Recalcule la chaîne de signatures : la pièce est-elle intacte ? */
export async function verifyAdminConsentExports(): Promise<ConsentExportVerification | null> {
  try {
    return await goFetch<ConsentExportVerification>('/v1/admin/legal/consent-exports/verify');
  } catch {
    return null;
  }
}

// ─── Demandes d'effacement RGPD (Art. 17 & DSAR) ────────────────────

export interface DeletionRequestItem {
  id: string;
  userId: string;
  userEmail: string;
  userName?: string | null;
  status: 'PENDING' | 'PROCESSED' | string;
  reason?: string | null;
  requestedAt: string;
  processedAt?: string | null;
  daysRemaining: number;
  isUrgent: boolean;
}

export interface ErasureReceipt {
  receiptId: string;
  userId: string;
  emailHash: string;
  reason: string;
  erasedAt: string;
  proofSha256: string;
}

/** 🗑️ Liste des demandes d'effacement de compte RGPD (Art. 17). */
export async function getAdminDeletionRequests(): Promise<Read<DeletionRequestItem[]>> {
  return readOr('les demandes d’effacement', async () => {
    const data = await goFetch<{ items: DeletionRequestItem[] }>(
      '/v1/admin/compliance/deletion-requests'
    );
    return data.items ?? [];
  });
}

// ─── Rétention des données par table & Purge planifiée ───────────────

export interface RetentionPolicyRow {
  table: string;
  label: string;
  purpose: string;
  legalBasis: string;
  retentionPeriod: string;
  purgeRule: string;
  totalRows: number;
  expiredRows: number;
  lastPurgeAt?: string | null;
  isProtected: boolean;
}

export interface TablePurgeResultRow {
  table: string;
  deletedRows: number;
  durationMs: number;
  status: string;
  error?: string;
}

export interface RetentionPurgeSummary {
  purgedAt: string;
  dryRun: boolean;
  totalDeleted: number;
  totalDurationMs: number;
  results: TablePurgeResultRow[];
}

export interface RetentionJournalEntry {
  id: string;
  actorId: string;
  actorEmail: string;
  table: string;
  deleted: number;
  durationMs: number;
  dryRun: boolean;
  createdAt: string;
  metadata?: Record<string, unknown>;
}

/** 🛡️ Liste des politiques de rétention par table et métriques de lignes périmées. */
export async function getAdminRetentionPolicies(): Promise<Read<RetentionPolicyRow[]>> {
  return readOr('les politiques de rétention', async () => {
    const data = await goFetch<{ items: RetentionPolicyRow[] }>('/v1/admin/compliance/retention');
    return data.items ?? [];
  });
}

/** 📜 Journal des purges de rétention exécutées sur la plateforme. */
export async function getAdminRetentionJournal(limit = 50): Promise<Read<RetentionJournalEntry[]>> {
  return readOr('le journal des purges', async () => {
    const data = await goFetch<{ items: RetentionJournalEntry[] }>(
      `/v1/admin/compliance/retention/journal?limit=${limit}`
    );
    return data.items ?? [];
  });
}

// ─── Cycle de vie légal ──────────────────────────────────────────────

/** Une revue périodique suivie par la console. */
export interface AdminLegalReview {
  id: string;
  documentId: string;
  documentSlug: string;
  audience: string;
  ruleKey: string;
  label: string;
  legal: string;
  dueAt?: string;
  daysLeft: number;
  status: 'OPEN' | 'DRAFTED' | 'PUBLISHED' | 'DISMISSED';
  draftVersionId?: string;
  draftVersion?: string;
  draftScheduledAt?: string;
  notes?: string;
  openedAt?: string;
  completedAt?: string;
  reminders: number;
  remindersSent: number;
}

/** 🔄 Revues périodiques (échéances ouvertes et historique récent). */
export async function getAdminLegalReviews(limit = 100): Promise<Read<AdminLegalReview[]>> {
  return readOr('les revues réglementaires', async () => {
    const data = await goFetch<{ items: AdminLegalReview[] }>(
      `/v1/admin/legal/reviews?limit=${limit}`
    );
    return data.items ?? [];
  });
}

export interface FeatureFlagItem {
  key: string;
  is_enabled: boolean;
  description: string | null;
  target_roles: string[];
  updated_at?: string;
}

export interface AdminWorkQueueItem {
  key: string;
  label: string;
  href: string;
  count: number;
  assignedToMe: number;
  breached: number;
}

/** Priorité de triage, vocabulaire fermé côté Go. */
export type AdminQueuePriority = 'low' | 'normal' | 'high' | 'urgent';

/** État SLA dérivé de l'échéance et de l'état ouvert du dossier. */
export type AdminQueueSLAState = 'breached' | 'due_soon' | 'on_track' | 'closed';

export interface AdminQueueTriageEntry {
  queue: string;
  id: string;
  title: string;
  status: string;
  assignedTo: string | null;
  assignedName: string | null;
  priority: AdminQueuePriority;
  /** Échéance explicite (RFC3339), ou null = échéance SLA par défaut. */
  dueAt: string | null;
  /** Échéance effective, explicite ou par défaut (RFC3339). */
  slaDueAt: string;
  slaState: AdminQueueSLAState;
  assignedToMe: boolean;
  href: string;
}

export interface AdminWorkQueueView {
  items: AdminWorkQueueItem[];
  entries: AdminQueueTriageEntry[];
  assignedToMe: number;
  breached: number;
}

/** Vue agrégée des six files, avec leurs champs de triage. */
export async function getAdminWorkQueue(): Promise<Read<AdminWorkQueueView>> {
  return readOr('la file de travail', async () => {
    const body = await goFetch<Partial<AdminWorkQueueView>>('/v1/admin/work-queue');
    return {
      items: Array.isArray(body?.items) ? body.items : [],
      entries: Array.isArray(body?.entries) ? body.entries : [],
      assignedToMe: typeof body?.assignedToMe === 'number' ? body.assignedToMe : 0,
      breached: typeof body?.breached === 'number' ? body.breached : 0,
    };
  });
}

export interface AdminFeatureItem {
  key: string;
  status: string;
  notifyEnabled: boolean;
  flagKey: string | null;
  href: string | null;
  interested: number;
}

/** Registre opérationnel des fonctionnalités (statut, CTA, audience). */
export async function getAdminFeatures(): Promise<Read<AdminFeatureItem[]>> {
  return readOr('le registre des fonctionnalités', async () => {
    const body = await goFetch<{ items?: AdminFeatureItem[] | null }>('/v1/admin/features');
    return Array.isArray(body?.items) ? body.items : [];
  });
}

/** 🚩 Feature flags : lecture via l'API Go (capacité + audit), jamais Supabase. */
export async function getAdminFeatureFlags(): Promise<Read<FeatureFlagItem[]>> {
  return readOr('les feature flags', async () => {
    const body = await goFetch<{ items?: FeatureFlagItem[] | null }>('/v1/admin/feature-flags');
    return Array.isArray(body?.items)
      ? body.items.map((item) => ({ ...item, target_roles: item.target_roles ?? ['all'] }))
      : [];
  });
}

/** 👥 File de revue des imports d'abonnés (lots ouverts, plus anciens d'abord). */
export interface ImportBatchItem {
  id: string;
  publisherId: string;
  status: string;
  source: string;
  sourceDetail?: string;
  fileVersion: number;
  fileFingerprint?: string;
  rowCount: number;
  stats: Record<string, number>;
  decision?: string;
  publicReason?: string;
  submittedAt?: string;
  reviewDueAt?: string;
  suspendedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export async function getImportQueue(): Promise<{ batches: ImportBatchItem[] }> {
  return goFetch<{ batches: ImportBatchItem[] }>('/v1/admin/import/subscribers');
}

export interface ImportReviewRow {
  email: string;
  status: string;
  reason?: string;
}

export interface ImportReviewDecision {
  id: string;
  decision: string;
  actorKind: string;
  internalReason?: string;
  publicReason?: string;
  limits?: Record<string, unknown>;
  fileVersion: number;
  expiresAt?: string;
  createdAt: string;
}

export interface ImportReviewEvent {
  type: string;
  actorKind: string;
  detail?: Record<string, unknown>;
  createdAt: string;
}

export interface ImportReconfirmWave {
  id: string;
  batchId: string;
  status: string;
  waveSize: number;
  sentCount: number;
  confirmedCount: number;
  expiredCount: number;
  skippedCount: number;
  expiresAt?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ImportSendWave {
  id: string;
  batchId: string;
  status: string;
  budgetCap: number;
  budgetConsumed: number;
  sentCount: number;
  skippedCount: number;
  failedCount: number;
  hardBounceCount: number;
  complaintCount: number;
  unsubscribeCount: number;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ImportReview {
  batch: ImportBatchItem;
  declarations: Record<string, unknown>;
  proofRefs: string[];
  sourceDetail?: string;
  optInMethod?: string;
  stats: Record<string, number>;
  rows: ImportReviewRow[];
  rowCounts: Record<string, number>;
  decisions: ImportReviewDecision[];
  events: ImportReviewEvent[];
  signals: Record<string, unknown>;
  reconfirmWaves: ImportReconfirmWave[];
  sendWaves: ImportSendWave[];
}

/** 👥 Dossier complet d'un lot d'import (staff : motifs internes inclus). */
export async function getImportReview(id: string): Promise<ImportReview> {
  return goFetch<ImportReview>(`/v1/admin/import/subscribers/${encodeURIComponent(id)}`);
}
