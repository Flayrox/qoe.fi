package admin

import (
	"context"
	"errors"
	"net/http"
	"testing"
	"time"

	"github.com/qoefi/api/internal/subscriptions"
)

func TestManualPlusGrant_RequiresEndAndReason_AndAuditsBeforeAfter(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	seedAdmin(t, ctx)
	svc := newTestService()

	// Nettoyage des octrois/audits précédents pour ce compte de test.
	if _, err := poolTest.Exec(ctx,
		`DELETE FROM "SubscriptionGrant" WHERE "subjectType" = 'user' AND "subjectId" = $1`,
		adminReaderID); err != nil {
		t.Fatalf("clean grants: %v", err)
	}
	if _, err := poolTest.Exec(ctx,
		`DELETE FROM "AdminAuditLog" WHERE "action" IN ('subscription.grant', 'subscription.revoke')
		   AND "targetId" = $1`, adminReaderID); err != nil {
		t.Fatalf("clean audit: %v", err)
	}

	now := time.Now().UTC()
	end := now.AddDate(0, 0, 30).Format(time.RFC3339)

	// Plus manuel sans date de fin → refus (400 côté HTTP).
	if _, err := svc.GrantSubscription(ctx, adminAdminID, "user", adminReaderID, "plus", "", "", "offert"); !errors.Is(err, subscriptions.ErrInvalidGrant) {
		t.Fatalf("Plus sans fin = %v, attendu ErrInvalidGrant", err)
	}
	// Plus manuel sans motif → refus.
	if _, err := svc.GrantSubscription(ctx, adminAdminID, "user", adminReaderID, "plus", "", end, ""); !errors.Is(err, subscriptions.ErrInvalidGrant) {
		t.Fatalf("Plus sans motif = %v, attendu ErrInvalidGrant", err)
	}

	g, err := svc.GrantSubscription(ctx, adminAdminID, "user", adminReaderID, "plus", "", end, "offert presse")
	if err != nil {
		t.Fatalf("GrantSubscription Plus: %v", err)
	}
	if g.Source != "manual" || g.GrantedBy != adminAdminID || g.EndsAt == nil || !g.Effective {
		t.Fatalf("octroi manuel inattendu: %+v", g)
	}

	// Audit : une ligne avec capacité, motif, before et after non nuls.
	var capability, reason string
	var before, after []byte
	if err := poolTest.QueryRow(ctx, `
		SELECT COALESCE("capability", ''), COALESCE("reason", ''), "before", "after"
		  FROM "AdminAuditLog"
		 WHERE action = 'subscription.grant' AND "targetId" = $1
		 ORDER BY "createdAt" DESC LIMIT 1`, adminReaderID).
		Scan(&capability, &reason, &before, &after); err != nil {
		t.Fatalf("audit grant: %v", err)
	}
	if capability != "admin.subscriptions.write" || reason != "offert presse" {
		t.Fatalf("audit capacité/motif = %q/%q", capability, reason)
	}
	if len(before) == 0 || len(after) == 0 {
		t.Fatalf("diff avant/après manquant: before=%s after=%s", before, after)
	}

	// Révocation : before/after non nuls, octroi inactif.
	revoked, err := svc.RevokeSubscriptionGrant(ctx, adminAdminID, g.ID)
	if err != nil {
		t.Fatalf("RevokeSubscriptionGrant: %v", err)
	}
	if revoked.Effective {
		t.Fatal("octroi encore effectif après révocation")
	}
	if err := poolTest.QueryRow(ctx, `
		SELECT "before", "after" FROM "AdminAuditLog"
		 WHERE action = 'subscription.revoke' AND "targetId" = $1
		 ORDER BY "createdAt" DESC LIMIT 1`, adminReaderID).Scan(&before, &after); err != nil {
		t.Fatalf("audit revoke: %v", err)
	}
	if len(before) == 0 || len(after) == 0 {
		t.Fatalf("diff révocation manquant: before=%s after=%s", before, after)
	}
}

func TestSearchAccounts_FindsReader(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	seedAdmin(t, ctx)
	svc := newTestService()

	items, err := svc.SearchAccounts(ctx, adminAdminID, "reader-adm", 10)
	if err != nil {
		t.Fatalf("SearchAccounts: %v", err)
	}
	if len(items) == 0 || items[0].ID != adminReaderID || items[0].Email != "reader-adm@test.dev" {
		t.Fatalf("résultat recherche inattendu: %+v", items)
	}
	// Trop court : pas de dump.
	if short, err := svc.SearchAccounts(ctx, adminAdminID, "r", 10); err != nil || len(short) != 0 {
		t.Fatalf("recherche trop courte = %v (%v), attendu vide", short, err)
	}
	const stranger = "00000000-0000-0000-0000-000000000000"
	if _, err := svc.SearchAccounts(ctx, stranger, "reader", 10); !errors.Is(err, errForbidden) {
		t.Fatalf("SearchAccounts stranger = %v, attendu errForbidden", err)
	}
}

func TestSubscriptionRoutes_Wiring(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	seedAdmin(t, ctx)
	r := newHTTPRouter()
	if _, err := poolTest.Exec(ctx, `DELETE FROM "StripeDispute" WHERE id = 'dp_http_test'`); err != nil {
		t.Fatalf("clean: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "StripeDispute" (id, "amountCents", currency, reason, status)
		VALUES ('dp_http_test', 399, 'eur', 'fraudulent', 'needs_response')`); err != nil {
		t.Fatalf("seed dispute: %v", err)
	}
	if w := do(r, http.MethodGet, "/v1/admin/subscriptions/accounts?q=reader", adminAdminID, ""); w.Code != http.StatusOK {
		t.Fatalf("accounts = %d %s", w.Code, w.Body.String())
	}
	if w := do(r, http.MethodGet, "/v1/admin/payments/disputes", adminAdminID, ""); w.Code != http.StatusOK {
		t.Fatalf("disputes = %d %s", w.Code, w.Body.String())
	}
	if w := do(r, http.MethodPost, "/v1/admin/payments/disputes/dp_http_test/resolve", adminAdminID, `{"note":"ok"}`); w.Code != http.StatusOK {
		t.Fatalf("resolve = %d %s", w.Code, w.Body.String())
	}
	if w := do(r, http.MethodPost, "/v1/admin/payments/disputes/dp_missing/resolve", adminAdminID, `{}`); w.Code != http.StatusNotFound {
		t.Fatalf("resolve inconnu = %d %s, attendu 404", w.Code, w.Body.String())
	}
}

func TestStripeDisputes_ListProofResolveAudit(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	seedAdmin(t, ctx)
	svc := newTestService()
	const disputeID = "dp_admin_test_1"
	if _, err := poolTest.Exec(ctx, `DELETE FROM "StripeDispute" WHERE id = $1`, disputeID); err != nil {
		t.Fatalf("clean dispute: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `DELETE FROM "AdminAuditLog" WHERE action = 'payment.dispute.resolve' AND "targetId" = $1`, disputeID); err != nil {
		t.Fatalf("clean audit: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "StripeDispute"
		    (id, "chargeId", "customerId", "userId", email, "amountCents", currency, reason, status, "openedAt")
		VALUES ($1, 'ch_1', 'cus_1', $2::uuid, 'reader-adm@test.dev', 399, 'eur', 'fraudulent', 'needs_response', now())`,
		disputeID, adminReaderID); err != nil {
		t.Fatalf("insert dispute: %v", err)
	}

	items, err := svc.ListStripeDisputes(ctx, adminAdminID, 50)
	if err != nil {
		t.Fatalf("ListStripeDisputes: %v", err)
	}
	var found *StripeDispute
	for i := range items {
		if items[i].ID == disputeID {
			found = &items[i]
			break
		}
	}
	if found == nil {
		t.Fatalf("litige %s absent de la liste", disputeID)
	}
	if found.AmountCents != 399 || found.Reason != "fraudulent" || found.Status != "needs_response" {
		t.Fatalf("litige mal lu: %+v", found)
	}
	if found.Proof == nil || found.Proof.AccountEmail != "reader-adm@test.dev" ||
		found.Proof.AccountCreatedAt == nil || len(found.Proof.Grants) < 0 {
		t.Fatalf("preuve incomplète: %+v", found.Proof)
	}

	// Résolution : marquée réglée, auditée avec before/after.
	resolved, err := svc.ResolveStripeDispute(ctx, adminAdminID, disputeID, "preuve envoyée")
	if err != nil {
		t.Fatalf("ResolveStripeDispute: %v", err)
	}
	if resolved.ResolvedAt == nil || resolved.ResolutionNote != "preuve envoyée" {
		t.Fatalf("litige non réglé: %+v", resolved)
	}
	var before, after []byte
	if err := poolTest.QueryRow(ctx, `
		SELECT "before", "after" FROM "AdminAuditLog"
		 WHERE action = 'payment.dispute.resolve' AND "targetId" = $1
		 ORDER BY "createdAt" DESC LIMIT 1`, disputeID).Scan(&before, &after); err != nil {
		t.Fatalf("audit résolution: %v", err)
	}
	if len(before) == 0 || len(after) == 0 {
		t.Fatalf("audit résolution sans diff: before=%s after=%s", before, after)
	}

	// Litige inconnu → sentinelle.
	if _, err := svc.ResolveStripeDispute(ctx, adminAdminID, "dp_missing", ""); !errors.Is(err, errDisputeNotFound) {
		t.Fatalf("résolution inconnue = %v, attendu errDisputeNotFound", err)
	}
	const stranger = "00000000-0000-0000-0000-000000000000"
	if _, err := svc.ListStripeDisputes(ctx, stranger, 10); !errors.Is(err, errForbidden) {
		t.Fatalf("ListStripeDisputes stranger = %v, attendu errForbidden", err)
	}
	if _, err := svc.ResolveStripeDispute(ctx, stranger, disputeID, ""); !errors.Is(err, errForbidden) {
		t.Fatalf("ResolveStripeDispute stranger = %v, attendu errForbidden", err)
	}
}
