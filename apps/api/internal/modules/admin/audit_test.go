package admin

// Tests du journal d'audit superadmin : les mutations sont TOUJOURS tracées,
// que le flag admin-audit-log soit actif ou non ; chaque bascule de permissions
// API / contrôle d'accès est tracée (qui, quand, quoi) et lisible via
// ListAuditLogs. Le flag ne pilote plus que le mode verbeux.

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/google/uuid"
	db "github.com/qoefi/api/internal/database"
)

func setAuditFlag(t *testing.T, ctx context.Context, enabled bool) {
	t.Helper()
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO feature_flags (key, is_enabled, description, target_roles)
		VALUES ('admin-audit-log', $1, 'test', '{admin}')
		ON CONFLICT (key) DO UPDATE SET is_enabled = EXCLUDED.is_enabled`, enabled); err != nil {
		t.Fatalf("set audit flag: %v", err)
	}
}

func countAuditEntries(t *testing.T, ctx context.Context) int {
	t.Helper()
	var n int
	if err := poolTest.QueryRow(ctx, `SELECT COUNT(*) FROM "AdminAuditLog"`).Scan(&n); err != nil {
		t.Fatalf("count audit: %v", err)
	}
	return n
}

func TestAuditLog_TracesPermissionChanges(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	seedAdmin(t, ctx)
	setAuditFlag(t, ctx, true)
	defer setAuditFlag(t, ctx, false)
	if _, err := poolTest.Exec(ctx, `DELETE FROM "AdminAuditLog"`); err != nil {
		t.Fatalf("clean audit: %v", err)
	}

	svc := NewService(poolTest)

	// Approbation modulable → entrée tracée.
	if err := svc.UpdateApiAccessStatus(ctx, adminAdminID, adminCreator, "approved", []string{"api:read", "webhooks"}); err != nil {
		t.Fatalf("UpdateApiAccessStatus: %v", err)
	}
	// Ajustement des permissions → entrée tracée.
	if err := svc.UpdateApiGrants(ctx, adminAdminID, adminCreator, []string{"api:read"}); err != nil {
		t.Fatalf("UpdateApiGrants: %v", err)
	}
	// Bascule de la coupure générale (via la config) → entrée tracée.
	if err := svc.UpsertSystemConfigs(ctx, adminAdminID, []SystemConfigItem{
		{Key: "API_ACCESS_DISABLED", Value: "true"},
	}); err != nil {
		t.Fatalf("UpsertSystemConfigs: %v", err)
	}
	// La base partagée est commune aux packages : ne pas laisser le coupe-circuit
	// actif pour les tests qui suivent.
	t.Cleanup(func() {
		_, _ = poolTest.Exec(context.Background(), `DELETE FROM "SystemConfig" WHERE key = 'API_ACCESS_DISABLED'`)
	})

	entries, err := svc.ListAuditLogs(ctx, adminAdminID, 50)
	if err != nil {
		t.Fatalf("ListAuditLogs: %v", err)
	}
	if len(entries) != 3 {
		t.Fatalf("entries = %d, attendu 3 (%+v)", len(entries), entries)
	}

	actions := map[string]AdminAuditEntry{}
	for _, e := range entries {
		actions[e.Action] = e
	}
	if e, ok := actions["api.access.status"]; !ok {
		t.Fatal("entrée api.access.status absente")
	} else if e.TargetID == nil || *e.TargetID != adminCreator || e.ActorID != adminAdminID {
		t.Fatalf("api.access.status cible/acteur = %+v", e)
	} else {
		var meta struct {
			Status string   `json:"status"`
			Grants []string `json:"grants"`
		}
		if err := json.Unmarshal(e.Metadata, &meta); err != nil || meta.Status != "approved" || len(meta.Grants) != 2 {
			t.Fatalf("metadata api.access.status = %s (err %v)", e.Metadata, err)
		}
	}
	if e, ok := actions["api.access.grants"]; !ok {
		t.Fatal("entrée api.access.grants absente")
	} else {
		var meta struct {
			Grants []string `json:"grants"`
		}
		if err := json.Unmarshal(e.Metadata, &meta); err != nil || len(meta.Grants) != 1 || meta.Grants[0] != "api:read" {
			t.Fatalf("metadata api.access.grants = %s (err %v)", e.Metadata, err)
		}
	}
	if e, ok := actions["access.control.config"]; !ok {
		t.Fatal("entrée access.control.config absente")
	} else if e.TargetType != "platform" {
		t.Fatalf("access.control.config targetType = %s, attendu platform", e.TargetType)
	} else {
		var meta struct {
			Key   string `json:"key"`
			Value string `json:"value"`
		}
		if err := json.Unmarshal(e.Metadata, &meta); err != nil || meta.Key != "API_ACCESS_DISABLED" || meta.Value != "true" {
			t.Fatalf("metadata access.control.config = %s (err %v)", e.Metadata, err)
		}
	}

	// Le nom de l'acteur est joint (qui).
	if e := actions["api.access.status"]; e.ActorEmail != "admin-adm@test.dev" || e.ActorName == nil || *e.ActorName != "Admin" {
		t.Fatalf("acteur = %+v", e)
	}

	// Modération suspend → tracée aussi.
	if _, err := svc.UpdateModeration(ctx, adminAdminID, adminCreator, ModerationInput{IsSuspended: boolPtr(true)}); err != nil {
		t.Fatalf("UpdateModeration: %v", err)
	}
	entries, _ = svc.ListAuditLogs(ctx, adminAdminID, 50)
	if len(entries) != 4 {
		t.Fatalf("entries après modération = %d, attendu 4", len(entries))
	}
	if entries[0].Action != "moderation.update" {
		t.Fatalf("dernière action = %s, attendu moderation.update", entries[0].Action)
	}
}

func TestAuditLog_WritesEvenWhenFlagOff(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	seedAdmin(t, ctx)
	setAuditFlag(t, ctx, false)
	if _, err := poolTest.Exec(ctx, `DELETE FROM "AdminAuditLog"`); err != nil {
		t.Fatalf("clean audit: %v", err)
	}

	// L'audit des mutations ne dépend plus du flag : une action sensible
	// reste visible même si le mode détaillé est désactivé.
	svc := NewService(poolTest)
	if err := svc.UpdateApiAccessStatus(ctx, adminAdminID, adminCreator, "approved", []string{"api:read"}); err != nil {
		t.Fatalf("UpdateApiAccessStatus: %v", err)
	}
	if n := countAuditEntries(t, ctx); n != 1 {
		t.Fatalf("audit entries = %d avec flag off, attendu 1", n)
	}

	if err := svc.UpdateApiAccessStatus(ctx, adminAdminID, adminCreator, "revoked", nil); err != nil {
		t.Fatalf("UpdateApiAccessStatus(revoked): %v", err)
	}
	if n := countAuditEntries(t, ctx); n != 2 {
		t.Fatalf("audit entries = %d, attendu 2", n)
	}

	// Les configs non-sensibles ne sont pas tracées (pas de bruit).
	if err := svc.UpsertSystemConfigs(ctx, adminAdminID, []SystemConfigItem{{Key: "hero_title_fr", Value: "Bonjour"}}); err != nil {
		t.Fatalf("UpsertSystemConfigs: %v", err)
	}
	if n := countAuditEntries(t, ctx); n != 2 {
		t.Fatalf("audit entries = %d après config banale, attendu 2", n)
	}
}

func TestAuditLog_ForbiddenForNonSuperadmin(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	seedAdmin(t, ctx)
	svc := NewService(poolTest)

	if _, err := svc.ListAuditLogs(ctx, adminCreator, 10); err != errForbidden {
		t.Fatalf("ListAuditLogs(creator) = %v, attendu errForbidden", err)
	}
}

type auditStubQuerier struct {
	adminQuerier
	inserted []db.InsertAdminAuditLogParams
}

func (q *auditStubQuerier) InsertAdminAuditLog(_ context.Context, arg db.InsertAdminAuditLogParams) error {
	q.inserted = append(q.inserted, arg)
	return nil
}

// TestLogAudit_UnconditionalWithoutDB vérifie sans base de données que
// logAudit écrit systématiquement dans AdminAuditLog même sans service de
// feature flags branché (aucun gating sur admin-audit-log).
func TestLogAudit_UnconditionalWithoutDB(t *testing.T) {
	stub := &auditStubQuerier{}
	svc := &Service{q: stub}
	actorID := uuid.NewString()

	svc.logAudit(context.Background(), actorID, "moderation.update", "user", "target-42", map[string]any{
		"suspended": true,
	})

	if len(stub.inserted) != 1 {
		t.Fatalf("InsertAdminAuditLog appelé %d fois, attendu 1", len(stub.inserted))
	}
	got := stub.inserted[0]
	if got.Action != "moderation.update" || got.TargetType != "user" {
		t.Fatalf("action/targetType inattendus : %+v", got)
	}
	if !got.TargetId.Valid || got.TargetId.String != "target-42" {
		t.Fatalf("targetId = %+v, attendu target-42", got.TargetId)
	}
	var meta map[string]bool
	if err := json.Unmarshal([]byte(got.Column5), &meta); err != nil || !meta["suspended"] {
		t.Fatalf("metadata = %q (err=%v)", got.Column5, err)
	}
}
