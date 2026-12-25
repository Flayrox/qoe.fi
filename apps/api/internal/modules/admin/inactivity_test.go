package admin

import (
	"context"
	"errors"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/qoefi/api/internal/adminauthz"
)

func TestAdminPausedSubscribers_ListAndReactivate(t *testing.T) {
	ctx := context.Background()
	seedAdmin(t, ctx)
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "Subscriber" (id, email, "publisherId", "receiveArticles", "isPaused",
			"pausedAt", "pauseReason", "inactivityReminderSentAt", "lastActivityAt",
			"confirmedAt", locale, "createdAt", "updatedAt")
		VALUES
		  ('sub_admin_paused', 'pause-admin@test.dev', 'pub_adm_001', false, true,
		   now() - interval '1 day', 'inactivity', now() - interval '40 days',
		   now() - interval '220 days', now() - interval '260 days', 'fr', now() - interval '300 days', now()),
		  ('sub_admin_active', 'actif-admin@test.dev', 'pub_adm_001', true, false,
		   NULL, NULL, NULL, now(), now(), 'fr', now(), now())`); err != nil {
		t.Fatalf("seed paused subscriber: %v", err)
	}
	svc := NewService(poolTest)

	items, total, err := svc.ListPausedSubscribers(ctx, adminAdminID, 50, 0)
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if total != 1 || len(items) != 1 || items[0].ID != "sub_admin_paused" {
		t.Fatalf("liste pauses = total %d items %+v", total, items)
	}
	if items[0].Email != "pause-admin@test.dev" || items[0].PublisherName == "" ||
		items[0].PausedAt == nil || items[0].InactivityReminderSentAt == nil ||
		items[0].LastActivityAt == nil || items[0].Locale != "fr" {
		t.Fatalf("champs pause incomplets: %+v", items[0])
	}

	// Un non-superadmin ne lit ni ne réactive.
	if _, _, err := svc.ListPausedSubscribers(ctx, adminCreator, 50, 0); !errors.Is(err, errForbidden) {
		t.Fatalf("list non-superadmin err=%v, attendu errForbidden", err)
	}

	updated, err := svc.ReactivateSubscriber(ctx, adminAdminID, "sub_admin_paused")
	if err != nil {
		t.Fatalf("reactivate: %v", err)
	}
	if updated.ID != "sub_admin_paused" || updated.PausedAt != nil || updated.InactivityReminderSentAt != nil || updated.LastActivityAt == nil {
		t.Fatalf("retour réactivation inattendu: %+v", updated)
	}
	var receive, paused bool
	var pausedAt, pauseReason, reminder, lastActivity *string
	if err := poolTest.QueryRow(ctx, `
		SELECT "receiveArticles", "isPaused", "pausedAt"::text, "pauseReason",
		       "inactivityReminderSentAt"::text, "lastActivityAt"::text
		FROM "Subscriber" WHERE id = 'sub_admin_paused'`).Scan(
		&receive, &paused, &pausedAt, &pauseReason, &reminder, &lastActivity); err != nil {
		t.Fatalf("read subscriber: %v", err)
	}
	if !receive || paused || pausedAt != nil || pauseReason != nil || reminder != nil || lastActivity == nil {
		t.Fatalf("réactivation incomplète: receive=%v paused=%v pausedAt=%v reason=%v reminder=%v lastActivity=%v",
			receive, paused, pausedAt, pauseReason, reminder, lastActivity)
	}

	// Trace d'audit avec capacité et avant/après.
	var action, capability string
	if err := poolTest.QueryRow(ctx, `
		SELECT action, COALESCE(capability, '') FROM "AdminAuditLog"
		WHERE action = 'subscriber.reactivate' AND "targetId" = 'sub_admin_paused'
		ORDER BY "createdAt" DESC LIMIT 1`).Scan(&action, &capability); err != nil {
		t.Fatalf("audit: %v", err)
	}
	if action != "subscriber.reactivate" || capability != string(adminauthz.SubscriptionsWrite) {
		t.Fatalf("audit inattendu: action=%q capability=%q", action, capability)
	}

	// Déjà réactivé → conflit métier ; inconnu → ErrNoRows.
	if _, err := svc.ReactivateSubscriber(ctx, adminAdminID, "sub_admin_paused"); !errors.Is(err, errSubscriberNotPaused) {
		t.Fatalf("seconde réactivation err=%v, attendu errSubscriberNotPaused", err)
	}
	if _, err := svc.ReactivateSubscriber(ctx, adminAdminID, "sub_inexistant"); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("réactivation inconnue err=%v, attendu ErrNoRows", err)
	}
	_, total, err = svc.ListPausedSubscribers(ctx, adminAdminID, 50, 0)
	if err != nil || total != 0 {
		t.Fatalf("liste après réactivation: total=%d err=%v", total, err)
	}
}
