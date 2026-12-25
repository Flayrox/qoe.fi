package users

import (
	"context"
	"errors"
	"strings"
	"testing"
)

// Une adresse jetable est refusée à la création du compte, sans ligne User,
// et un SecurityEvent signup.disposable_email est journalisé pour l'admin.
// Un compte existant avec une adresse jetable n'est jamais cassé.
func TestSyncUserRejectsDisposableEmail(t *testing.T) {
	requirePool(t)
	ctx := context.Background()
	svc := NewService(poolTest)
	freshID := "00000000-0000-0000-0000-0000000000d1"
	existingID := "00000000-0000-0000-0000-0000000000d2"
	cleanup := func() {
		_, _ = poolTest.Exec(ctx, `DELETE FROM "User" WHERE id IN ($1, $2)`, freshID, existingID)
		_, _ = poolTest.Exec(ctx, `DELETE FROM "SecurityEvent" WHERE "eventType" = 'signup.disposable_email' AND metadata->>'domain' = 'yopmail.com'`)
	}
	cleanup()
	t.Cleanup(cleanup)

	claims := map[string]any{"email": "alice@yopmail.com", "user_metadata": map[string]any{}}
	created, _, err := svc.SyncUserFromAuth(ctx, freshID, claims)
	if !errors.Is(err, ErrDisposableEmail) {
		t.Fatalf("err = %v, attendu ErrDisposableEmail", err)
	}
	if created {
		t.Fatal("created = true, attendu false")
	}
	var n int
	if err := poolTest.QueryRow(ctx, `SELECT COUNT(*) FROM "User" WHERE id = $1`, freshID).Scan(&n); err != nil {
		t.Fatalf("count: %v", err)
	}
	if n != 0 {
		t.Fatal("ligne User créée pour une adresse jetable")
	}
	var meta string
	if err := poolTest.QueryRow(ctx, `
		SELECT metadata::text FROM "SecurityEvent"
		WHERE "eventType" = 'signup.disposable_email' AND metadata->>'domain' = 'yopmail.com'
		ORDER BY "createdAt" DESC LIMIT 1`).Scan(&meta); err != nil {
		t.Fatalf("événement de sécurité absent: %v", err)
	}
	if !strings.Contains(meta, "disposable_email") || !strings.Contains(meta, "blocked") {
		t.Fatalf("métadonnées inattendues: %s", meta)
	}

	// Compte existant (adresse jetable déjà en base) : le login continue de marcher.
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "User" (id, email, name, username, role, "hasCompletedOnboarding", "createdAt", "updatedAt")
		VALUES ($1, 'bob@yopmail.com', 'Bob', 'bobyop', 'user', true, now(), now())`, existingID); err != nil {
		t.Fatalf("seed existing: %v", err)
	}
	created, _, err = svc.SyncUserFromAuth(ctx, existingID, map[string]any{
		"email": "bob@yopmail.com", "user_metadata": map[string]any{},
	})
	if err != nil {
		t.Fatalf("compte existant ne doit pas être bloqué: %v", err)
	}
	if created {
		t.Fatal("created = true pour un compte existant")
	}
}
