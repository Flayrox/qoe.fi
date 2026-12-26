// =====================================================================
// 🗺️ admin-coverage — aucune route orpheline, aucun écran fantôme
// =====================================================================
// Chaque route `/v1/admin/*` est classée ici : soit un écran la porte, soit
// elle est « API-only » AVEC une justification écrite (jamais un silence).
//
// Le manifeste n'est pas décoratif : `coverage_manifest_test.go` (côté Go) relit
// ce fichier, exige que TOUTES les routes montées y figurent, refuse toute entrée
// périmée, et vérifie qu'un écran déclaré appelle RÉELLEMENT le chemin dans ses
// sources. Ajouter une route côté API sans la classer ici casse la CI.
//
// Convention de clé : `METHOD /chemin` — exactement la clé du registre Go.
// =====================================================================

export interface AdminRouteCoverage {
  /** Écran de la console qui porte la route (`/admin/...`), ou null. */
  screen: string | null;
  /** Justification obligatoire quand aucun écran ne porte la route. */
  reason: string;
}

/** Route portée par un écran de la console. */
const via = (screen: string): AdminRouteCoverage => ({ screen, reason: '' });

/** Route sans écran, avec sa raison d'être — jamais un oubli silencieux. */
const apiOnly = (reason: string): AdminRouteCoverage => ({ screen: null, reason });

export const ADMIN_ROUTE_COVERAGE: Record<string, AdminRouteCoverage> = {
  // ── Pilotage ──────────────────────────────────────────────────────────
  // L'identité n'est pas un écran : le layout la résout à chaque requête pour
  // filtrer la navigation et masquer ce qui répondrait 403.
  'GET /v1/admin/me': apiOnly(
    'L’identité est résolue par le layout de la console à chaque requête ; elle n’a pas d’écran propre.'
  ),
  'GET /v1/admin/dashboard': via('/admin'),
  'GET /v1/admin/work-queue': via('/admin/work'),
  'GET /v1/admin/storage/usage': via('/admin/storage'),
  'GET /v1/admin/health': via('/admin/health'),
  'GET /v1/admin/slo': via('/admin/health'),
  'GET /v1/admin/audit-log': via('/admin/audit'),
  'POST /v1/admin/audit/signed-export': via('/admin/audit'),
  'GET /v1/admin/access/decisions': via('/admin/access/decisions'),

  // ── Modération ────────────────────────────────────────────────────────
  'GET /v1/admin/users': via('/admin/users'),
  'GET /v1/admin/users/{userID}': via('/admin/users'),
  'PATCH /v1/admin/users/{userID}': via('/admin/users'),
  'POST /v1/admin/users/{userID}/revoke-sessions': via('/admin/users'),
  'POST /v1/admin/users/{userID}/dsar-export': via('/admin/users'),
  'POST /v1/admin/users/{userID}/erase': via('/admin/users'),
  'GET /v1/admin/reports': via('/admin/reports'),
  'PATCH /v1/admin/reports/{id}': via('/admin/reports'),
  'PUT /v1/admin/reports/{id}/triage': via('/admin/work'),
  'GET /v1/admin/abuse/decisions': via('/admin/abuse'),
  'PATCH /v1/admin/abuse/decisions': via('/admin/abuse'),
  'PUT /v1/admin/abuse/decisions/{id}/triage': via('/admin/work'),
  'GET /v1/admin/abuse/metrics': via('/admin/abuse'),
  'GET /v1/admin/security/overview': via('/admin/security'),
  'POST /v1/admin/security/trust/{userId}/recompute': via('/admin/security'),
  'POST /v1/admin/api-keys/{id}/quarantine': apiOnly(
    'Action d’urgence sécurité : mise en quarantaine lecture seule d’une clé API par l’équipe ops.'
  ),
  'DELETE /v1/admin/api-keys/{id}/quarantine': apiOnly(
    'Action d’urgence sécurité : levée de quarantaine lecture seule d’une clé API par l’équipe ops.'
  ),
  'POST /v1/admin/publishers/{id}/api-quarantine': apiOnly(
    'Action d’urgence sécurité : passage en lecture seule de l’API d’une publication par l’équipe ops.'
  ),
  'DELETE /v1/admin/publishers/{id}/api-quarantine': apiOnly(
    'Action d’urgence sécurité : levée de quarantaine API d’une publication par l’équipe ops.'
  ),
  'GET /v1/admin/abuse/incidents': via('/admin/incidents'),
  'POST /v1/admin/abuse/incidents': via('/admin/incidents'),
  'PATCH /v1/admin/abuse/incidents/{id}': via('/admin/incidents'),
  'GET /v1/admin/abuse/appeals': via('/admin/appeals'),
  'GET /v1/admin/abuse/appeals/{id}': via('/admin/appeals'),
  'PATCH /v1/admin/abuse/appeals/{id}': via('/admin/appeals'),
  'PUT /v1/admin/abuse/appeals/{id}/triage': via('/admin/work'),

  // ── Communauté ────────────────────────────────────────────────────────
  'GET /v1/admin/support/tickets': via('/admin/support'),
  'GET /v1/admin/support/tickets/{id}': via('/admin/support'),
  'POST /v1/admin/support/tickets/{id}/assign': via('/admin/support'),
  'PUT /v1/admin/support/tickets/{id}/triage': via('/admin/work'),
  'PATCH /v1/admin/support/tickets/{id}': via('/admin/support'),
  'GET /v1/admin/support/metrics': via('/admin/support'),
  'GET /v1/admin/support/articles': via('/admin/support/articles'),
  'POST /v1/admin/support/articles': via('/admin/support/articles'),
  'GET /v1/admin/support/articles/{id}': via('/admin/support/articles'),
  'PATCH /v1/admin/support/articles/{id}': via('/admin/support/articles'),
  'GET /v1/admin/subscriptions/grants': via('/admin/subscriptions'),
  'GET /v1/admin/subscriptions/accounts': via('/admin/subscriptions'),
  'GET /v1/admin/payments/overview': via('/admin/subscriptions'),
  'POST /v1/admin/payments/{id}/refund': via('/admin/subscriptions'),
  'GET /v1/admin/payments/disputes': via('/admin/subscriptions'),
  'POST /v1/admin/payments/disputes/{id}/resolve': via('/admin/subscriptions'),
  'POST /v1/admin/subscriptions/grants': via('/admin/subscriptions'),
  'POST /v1/admin/subscriptions/grants/{id}/revoke': via('/admin/subscriptions'),
  'POST /v1/admin/subscribers/signed-export': via('/admin/subscriptions'),
  'GET /v1/admin/subscribers/paused': via('/admin/subscriptions'),
  'POST /v1/admin/subscribers/{id}/reactivate': via('/admin/subscriptions'),
  // Le palier email Pro vise UNE publication connue par son identifiant. L'API
  // n'expose aucune route de liste des publications et la fiche d'un compte ne
  // porte pas l'état courant : afficher une bascule sans son état serait un
  // mensonge. L'écran viendra avec la liste des publications (freemium).
  'PATCH /v1/admin/publishers/{id}': apiOnly(
    'Bascule email Pro d’une publication : sans route de liste ni état courant lisible, la console ne peut pas l’afficher honnêtement.'
  ),
  'GET /v1/admin/import/subscribers': via('/admin/imports'),
  'GET /v1/admin/import/subscribers/{id}': via('/admin/imports/[id]'),
  'GET /v1/admin/import/subscribers/{id}/reconfirm': via('/admin/imports/[id]'),
  'GET /v1/admin/import/subscribers/{id}/send-waves': via('/admin/imports/[id]'),
  'POST /v1/admin/import/subscribers/{id}/claim': via('/admin/imports/[id]'),
  'POST /v1/admin/import/subscribers/{id}/decide': via('/admin/imports/[id]'),
  'PUT /v1/admin/import/subscribers/{id}/triage': via('/admin/work'),
  'POST /v1/admin/import/subscribers/{id}/reconfirm': via('/admin/imports/[id]'),
  'POST /v1/admin/import/subscribers/{id}/reconfirm/purge': via('/admin/imports/[id]'),
  'POST /v1/admin/import/subscribers/{id}/send-wave': via('/admin/imports/[id]'),
  'POST /v1/admin/import/subscribers/{id}/send-waves/{waveId}/cancel': via('/admin/imports/[id]'),

  // ── Produit ───────────────────────────────────────────────────────────
  'GET /v1/admin/widgets': via('/admin/widgets'),
  'POST /v1/admin/widgets/featured': via('/admin/widgets'),
  'POST /v1/admin/widgets/trends': via('/admin/widgets'),
  'DELETE /v1/admin/widgets/trends/{id}': via('/admin/widgets'),
  'PATCH /v1/admin/widgets/trends/{id}': via('/admin/widgets'),
  'POST /v1/admin/widgets/promos': via('/admin/widgets'),
  'DELETE /v1/admin/widgets/promos/{id}': via('/admin/widgets'),
  'PATCH /v1/admin/widgets/promos/{id}': via('/admin/widgets'),
  // Les placements vivent dans l'écran Notifications (gestion des bandeaux
  // in-app, au même endroit que les livraisons qu'ils déclenchent).
  'GET /v1/admin/placements': via('/admin/notifications'),
  'POST /v1/admin/placements': via('/admin/notifications'),
  'PUT /v1/admin/placements/{id}': via('/admin/notifications'),
  'DELETE /v1/admin/placements/{id}': via('/admin/notifications'),
  'GET /v1/admin/deliveries': via('/admin/notifications'),
  'POST /v1/admin/deliveries/{id}/retry': via('/admin/notifications'),
  'GET /v1/admin/outbox/metrics': via('/admin/notifications'),
  'POST /v1/admin/outbox/retry-all': via('/admin/notifications'),
  'POST /v1/admin/outbox/unlock-stuck': via('/admin/notifications'),
  'POST /v1/admin/outbox/batch-retry': via('/admin/notifications'),
  // Santé e-mail et liste de suppression (retrait motivé, N2, audité).
  'GET /v1/admin/email-health': via('/admin/email-health'),
  'GET /v1/admin/email-health/suppressions': via('/admin/email-health'),
  'DELETE /v1/admin/email-health/suppressions/{email}': via('/admin/email-health'),
  // ── Modération e-mail (garde-fous) — API-only pour l'instant ────────────
  'GET /v1/admin/email/publishers': apiOnly(
    'Pilotage des plafonds et suspensions e-mail par publication : exposé côté API pour l’instant, l’écran de modération e-mail reste à construire (documenté dans docs/EMAIL-ADMIN.md).'
  ),
  'PATCH /v1/admin/email/publishers/{id}': apiOnly(
    'Couper, suspendre ou modifier les plafonds d’une publication : acte de modération exposé côté API avant son écran dédié.'
  ),
  'GET /v1/admin/email/issues/pending': apiOnly(
    'File de revue humaine des premières newsletters : exposée côté API avant l’écran de modération.'
  ),
  'POST /v1/admin/email/issues/{id}/review': apiOnly(
    'Validation ou refus humain d’une première newsletter : exposé côté API avant l’écran de modération.'
  ),
  'POST /v1/admin/email/exclusions': apiOnly(
    'Liste d’exclusion e-mail globale : exposée côté API avant son écran dédié.'
  ),
  'GET /v1/admin/email/moderation-log': apiOnly(
    'Journal des décisions de modération e-mail : exposé côté API avant son écran dédié.'
  ),
  'GET /v1/admin/email/policy': apiOnly(
    'Réglages e-mail globaux (plafonds, noms interdits, approbation, durées) : exposés côté API avant leur écran de configuration.'
  ),
  'PUT /v1/admin/email/policy': apiOnly(
    'Mise à jour des réglages e-mail globaux : exposée côté API avant leur écran de configuration.'
  ),
  'POST /v1/admin/email/retry-failed': apiOnly(
    'Relance des livraisons e-mail en échec après une panne passagère : bouton d’exploitation exposé côté API avant son branchement dans la console.'
  ),
  'GET /v1/admin/campaigns': via('/admin/campaigns'),
  'POST /v1/admin/campaigns': via('/admin/campaigns'),
  'GET /v1/admin/campaigns/{id}': via('/admin/campaigns'),
  'PATCH /v1/admin/campaigns/{id}': via('/admin/campaigns'),
  'POST /v1/admin/campaigns/{id}/submit': via('/admin/campaigns'),
  'POST /v1/admin/campaigns/{id}/approve': via('/admin/campaigns'),
  'POST /v1/admin/campaigns/{id}/start': via('/admin/campaigns'),
  'POST /v1/admin/campaigns/{id}/pause': via('/admin/campaigns'),
  'POST /v1/admin/campaigns/{id}/cancel': via('/admin/campaigns'),

  // Annonce globale (bannière suspendue multi-pages).
  'GET /v1/admin/announcement': via('/admin/notifications'),
  'PUT /v1/admin/announcement': via('/admin/notifications'),

  // Bac à sable & simulation contrôlée (Lot D6).
  'GET /v1/admin/sandbox/scenarios': via('/admin/sandbox'),
  'POST /v1/admin/sandbox/seed': via('/admin/sandbox'),
  'POST /v1/admin/sandbox/impersonate': via('/admin/sandbox'),

  // Vues sauvegardées d'équipe en base (Lot B3).
  'GET /v1/admin/views/{resource}': via('/admin/work'),
  'POST /v1/admin/views/{resource}': via('/admin/work'),
  'DELETE /v1/admin/views/{resource}/{id}': via('/admin/work'),

  // ── Plateforme ────────────────────────────────────────────────────────
  'GET /v1/admin/feature-flags': via('/admin/config'),
  'PUT /v1/admin/feature-flags/{key}': via('/admin/config'),
  'GET /v1/admin/features': via('/admin/features'),
  'PATCH /v1/admin/features/{key}': via('/admin/features'),
  'GET /v1/admin/config': via('/admin/config'),
  'PUT /v1/admin/config': via('/admin/config'),
  'DELETE /v1/admin/config/{key}': via('/admin/config'),
  'PUT /v1/admin/reserved-identifiers/{kind}': via('/admin/config'),
  'GET /v1/admin/registrations/allowlist': via('/admin/config'),
  'POST /v1/admin/registrations/allowlist': via('/admin/config'),
  'DELETE /v1/admin/registrations/allowlist/{email}': via('/admin/config'),
  'GET /v1/admin/oauth/clients': via('/admin/oauth'),
  'PATCH /v1/admin/oauth/clients/{id}': via('/admin/oauth'),
  'GET /v1/admin/api-applicants': via('/admin/api'),
  'PATCH /v1/admin/api-applicants/{userID}': via('/admin/api'),
  'PATCH /v1/admin/api-applicants/{userID}/grants': via('/admin/api'),
  'GET /v1/admin/api-access/modules': via('/admin/api'),
  'PATCH /v1/admin/api-access/modules': via('/admin/api'),

  // Contenu juridique : rédaction, versions, cycle de vie, revues.
  'GET /v1/admin/legal': via('/admin/legal'),
  'POST /v1/admin/legal': via('/admin/legal'),
  'PATCH /v1/admin/legal/{id}': via('/admin/legal'),
  'DELETE /v1/admin/legal/{id}': via('/admin/legal'),
  'GET /v1/admin/legal/{id}/versions': via('/admin/legal'),
  'POST /v1/admin/legal/{id}/versions': via('/admin/legal'),
  'PATCH /v1/admin/legal/versions/{versionID}': via('/admin/legal'),
  'DELETE /v1/admin/legal/versions/{versionID}': via('/admin/legal'),
  'POST /v1/admin/legal/versions/{versionID}/publish': via('/admin/legal'),
  'POST /v1/admin/legal/versions/{versionID}/request-publish': via('/admin/legal'),
  'POST /v1/admin/legal/versions/{versionID}/archive': via('/admin/legal'),
  'POST /v1/admin/legal/versions/{versionID}/schedule': via('/admin/legal'),
  'POST /v1/admin/legal/seed': via('/admin/legal'),
  'POST /v1/admin/legal/lifecycle/run': via('/admin/legal'),
  'GET /v1/admin/legal/stats': via('/admin/legal'),
  'GET /v1/admin/legal/reviews': via('/admin/legal'),
  'POST /v1/admin/legal/reviews': via('/admin/legal'),
  'POST /v1/admin/legal/reviews/{reviewID}/dismiss': via('/admin/legal'),
  // Conformité : preuves de consentement, cookies, avis, exports et demandes RGPD.
  'GET /v1/admin/compliance/deletion-requests': via('/admin/compliance'),
  'GET /v1/admin/compliance/retention': via('/admin/retention'),
  'POST /v1/admin/compliance/retention/purge': via('/admin/retention'),
  'GET /v1/admin/compliance/retention/journal': via('/admin/retention'),
  'GET /v1/admin/legal/compliance': via('/admin/compliance'),
  'GET /v1/admin/legal/acceptances': via('/admin/compliance'),
  'GET /v1/admin/legal/consent-exports': via('/admin/compliance'),
  'GET /v1/admin/legal/consent-exports/verify': via('/admin/compliance'),
  'POST /v1/admin/legal/consent-exports': via('/admin/compliance'),
  'POST /v1/admin/compliance/exports/verify': via('/admin/compliance'),
  'GET /v1/admin/legal/cookie-consents': via('/admin/compliance'),
  'GET /v1/admin/legal/notices': via('/admin/compliance'),
  // Doubles validations : la file des actes N3 et leur décision.
  'GET /v1/admin/approvals': via('/admin/approvals'),
  'POST /v1/admin/approvals/{id}/decide': via('/admin/approvals'),
  'PUT /v1/admin/approvals/{id}/triage': via('/admin/work'),
  // Accès staff : attributions, explication, matrice, vocabulaire.
  'GET /v1/admin/access/grants': via('/admin/access'),
  'POST /v1/admin/access/grants': via('/admin/access'),
  'POST /v1/admin/access/grants/{userID}/{roleKey}/revoke': via('/admin/access'),
  'GET /v1/admin/access/people': via('/admin/access'),
  'GET /v1/admin/access/people/{userID}': via('/admin/access'),
  'GET /v1/admin/access/roles': via('/admin/access/roles'),
  'GET /v1/admin/access/capabilities': via('/admin/access/roles'),
  // MFA staff : inventaire et exigence de preuve forte.
  'GET /v1/admin/access/mfa': via('/admin/access'),
  'PUT /v1/admin/access/mfa/enforcement': via('/admin/access'),
  // Revue périodique et cycle de vie des accès staff (plan, Phase 8).
  'GET /v1/admin/access/reviews': via('/admin/access'),
  'GET /v1/admin/access/reviews/{period}': via('/admin/access'),
  'POST /v1/admin/access/reviews/snapshot': via('/admin/access'),
};

/** Nombre de routes classées (le test Go vérifie qu'il n'en manque aucune). */
export const ADMIN_ROUTE_COUNT = Object.keys(ADMIN_ROUTE_COVERAGE).length;

/** Routes portées par un écran. */
export function routesWithScreen(): string[] {
  return Object.entries(ADMIN_ROUTE_COVERAGE)
    .filter(([, coverage]) => coverage.screen !== null)
    .map(([key]) => key);
}

/** Routes API-only, avec leur justification (les orphelines assumées). */
export function apiOnlyRoutes(): { key: string; reason: string }[] {
  return Object.entries(ADMIN_ROUTE_COVERAGE)
    .filter(([, coverage]) => coverage.screen === null)
    .map(([key, coverage]) => ({ key, reason: coverage.reason }));
}

/** Part des routes portées par un écran (affichée sur le tableau de bord). */
export function coverageRatio(): { covered: number; total: number; percent: number } {
  const total = ADMIN_ROUTE_COUNT;
  const covered = routesWithScreen().length;
  return { covered, total, percent: total === 0 ? 0 : Math.round((covered / total) * 100) };
}
