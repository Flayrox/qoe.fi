package users

import (
	"context"
	"testing"
)

func TestProfile_TouchesLastSeenAt(t *testing.T) {
	ctx := context.Background()
	seedMe(t)
	svc := NewService(poolTest)

	if _, err := svc.Profile(ctx, userID); err != nil {
		t.Fatalf("Profile: %v", err)
	}
	var lastSeen *string
	if err := poolTest.QueryRow(ctx, `SELECT "lastSeenAt"::text FROM "User" WHERE id = $1`, userID).Scan(&lastSeen); err != nil {
		t.Fatalf("read lastSeenAt: %v", err)
	}
	if lastSeen == nil {
		t.Fatal("GET /v1/me n'a pas daté la dernière activité du compte")
	}
}
