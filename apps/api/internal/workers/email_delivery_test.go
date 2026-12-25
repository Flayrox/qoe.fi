package workers

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/qoefi/api/internal/publicurl"
)

// stubEmailProvider enregistre les messages envoyés (ou échoue selon err).
type stubEmailProvider struct {
	name string
	err  error
	sent []EmailMessage
}

func (s *stubEmailProvider) Name() string { return s.name }

func (s *stubEmailProvider) Send(_ context.Context, m EmailMessage) error {
	s.sent = append(s.sent, m)
	return s.err
}

// seedEmailDeliveryFixtures pose 2 users, 1 notification et 1 livraison QUEUED.
func seedEmailDeliveryFixtures(t *testing.T, deliveryID, notifType string) {
	requirePool(t)
	t.Helper()
	ctx := context.Background()
	if _, err := poolTest.Exec(ctx, `TRUNCATE TABLE "NotificationDelivery", "Notification", "NotificationPreference", "User" CASCADE`); err != nil {
		t.Fatalf("truncate: %v", err)
	}
	for _, u := range []struct{ id, email string }{
		{"10000000-0000-0000-0000-0000000000e1", "reader@test.dev"},
		{"10000000-0000-0000-0000-0000000000e2", "sender@test.dev"},
	} {
		if _, err := poolTest.Exec(ctx,
			`INSERT INTO "User" (id, email, name, role, "createdAt", "updatedAt")
			 VALUES ($1, $2, $2, 'user', now(), now())`, u.id, u.email); err != nil {
			t.Fatalf("user: %v", err)
		}
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "Notification" (id, "recipientId", "senderId", type, "createdAt")
		VALUES ('notif_email_1', $1, $2, $3::"NotificationType", now())`,
		"10000000-0000-0000-0000-0000000000e1",
		"10000000-0000-0000-0000-0000000000e2", notifType); err != nil {
		t.Fatalf("notification: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "NotificationDelivery" (id, "notificationId", channel, status, recipient, attempts, "availableAt", "dedupeKey", "createdAt", "updatedAt")
		VALUES ($1, 'notif_email_1', 'EMAIL', 'QUEUED', 'reader@test.dev', 0, now() - interval '1 hour', $2, now(), now())`,
		deliveryID, deliveryID+":EMAIL"); err != nil {
		t.Fatalf("delivery: %v", err)
	}
}

func TestEmailDelivery_DrainSendsAndMarksSent(t *testing.T) {
	seedEmailDeliveryFixtures(t, "del_email_ok", "LIKE")

	stub := &stubEmailProvider{name: "stub"}
	sent, failed, err := drainNotificationEmailOutboxOnce(context.Background(), poolTest, stub, "noreply@qoe.fi", 50)
	if err != nil {
		t.Fatalf("drain: %v", err)
	}
	if sent != 1 || failed != 0 {
		t.Fatalf("sent=%d failed=%d, attendu 1/0", sent, failed)
	}
	if len(stub.sent) != 1 || stub.sent[0].To != "reader@test.dev" {
		t.Fatalf("messages envoyés: %+v", stub.sent)
	}
	if stub.sent[0].Subject == "" || !strings.Contains(stub.sent[0].Subject, "qoe.fi") {
		t.Errorf("sujet inattendu: %q", stub.sent[0].Subject)
	}
	prefsURL := publicurl.Reader() + "/settings/notifications"
	if !strings.Contains(stub.sent[0].HTML, prefsURL) || !strings.Contains(stub.sent[0].HTML, "tout couper") {
		t.Errorf("HTML sans lien préférences exploitable: %s", stub.sent[0].HTML)
	}
	if stub.sent[0].Text == "" || !strings.Contains(stub.sent[0].Text, prefsURL) {
		t.Errorf("version texte absente ou sans lien préférences: %q", stub.sent[0].Text)
	}
	if strings.Contains(stub.sent[0].HTML, "protection de votre compte") {
		t.Errorf("pied de page générique erroné: %s", stub.sent[0].HTML)
	}

	var status, provider, lastError string
	if err := poolTest.QueryRow(context.Background(),
		`SELECT status, provider, "lastError" FROM "NotificationDelivery" WHERE id = 'del_email_ok'`).
		Scan(&status, &provider, &lastError); err != nil {
		t.Fatal(err)
	}
	if status != "SENT" || provider != "stub" || lastError != "" {
		t.Fatalf("statut=%s provider=%s lastError=%q, attendu SENT/stub/''", status, provider, lastError)
	}
}

func TestEmailDelivery_DrainMarksFailedOnProviderError(t *testing.T) {
	seedEmailDeliveryFixtures(t, "del_email_fail", "FOLLOW")

	stub := &stubEmailProvider{name: "stub", err: errors.New("smtp 550")}
	sent, failed, err := drainNotificationEmailOutboxOnce(context.Background(), poolTest, stub, "noreply@qoe.fi", 50)
	if err != nil {
		t.Fatalf("drain: %v", err)
	}
	if sent != 0 || failed != 1 {
		t.Fatalf("sent=%d failed=%d, attendu 0/1", sent, failed)
	}

	var status, lastError string
	if err := poolTest.QueryRow(context.Background(),
		`SELECT status, "lastError" FROM "NotificationDelivery" WHERE id = 'del_email_fail'`).
		Scan(&status, &lastError); err != nil {
		t.Fatal(err)
	}
	if status != "FAILED" || lastError != "smtp 550" {
		t.Fatalf("statut=%s lastError=%q, attendu FAILED/smtp 550", status, lastError)
	}
}

func TestEmailDelivery_SkipsWhenNotificationsEmailDisabled(t *testing.T) {
	seedEmailDeliveryFixtures(t, "del_email_pref_off", "LIKE")
	ctx := context.Background()
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "NotificationPreference" (id, "userId", "emailEnabled", "updatedAt")
		VALUES ('pref_email_off', '10000000-0000-0000-0000-0000000000e1', false, now())`); err != nil {
		t.Fatalf("prefs: %v", err)
	}
	stub := &stubEmailProvider{name: "stub"}
	sent, failed, err := drainNotificationEmailOutboxOnce(ctx, poolTest, stub, "noreply@qoe.fi", 50)
	if err != nil {
		t.Fatalf("drain: %v", err)
	}
	if sent != 0 || failed != 0 || len(stub.sent) != 0 {
		t.Fatalf("sent=%d failed=%d messages=%d, attendu 0/0/0", sent, failed, len(stub.sent))
	}
	var status, lastError string
	if err := poolTest.QueryRow(ctx,
		`SELECT status, COALESCE("lastError", '') FROM "NotificationDelivery" WHERE id = 'del_email_pref_off'`).
		Scan(&status, &lastError); err != nil {
		t.Fatal(err)
	}
	if status != "SKIPPED" || !strings.Contains(lastError, "désactivées") {
		t.Fatalf("statut=%s lastError=%q, attendu SKIPPED/désactivées", status, lastError)
	}
}

func TestEmailDelivery_SystemAlertHasPreferencesLinkAndEscapesContent(t *testing.T) {
	seedEmailDeliveryFixtures(t, "del_email_alert", "SYSTEM_ALERT")
	ctx := context.Background()
	if _, err := poolTest.Exec(ctx, `
		UPDATE "Notification"
		SET metadata = '{"title":"Avis <test>","message":"Message <b>important</b>","url":"/appeals"}'::jsonb
		WHERE id = 'notif_email_1'`); err != nil {
		t.Fatalf("metadata: %v", err)
	}
	stub := &stubEmailProvider{name: "stub"}
	if sent, failed, err := drainNotificationEmailOutboxOnce(ctx, poolTest, stub, "noreply@qoe.fi", 50); err != nil || sent != 1 || failed != 0 {
		t.Fatalf("drain: sent=%d failed=%d err=%v", sent, failed, err)
	}
	msg := stub.sent[0]
	prefsURL := publicurl.Reader() + "/settings/notifications"
	if !strings.Contains(msg.Subject, "Avis <test>") || !strings.Contains(msg.Subject, "qoe.fi") {
		t.Errorf("sujet inattendu: %q", msg.Subject)
	}
	if !strings.Contains(msg.HTML, "Avis &lt;test&gt;") || strings.Contains(msg.HTML, "<test>") || strings.Contains(msg.HTML, "<b>important</b>") {
		t.Errorf("contenu HTML non échappé: %s", msg.HTML)
	}
	if !strings.Contains(msg.HTML, prefsURL) || !strings.Contains(msg.Text, prefsURL) {
		t.Errorf("lien préférences manquant (HTML/texte): html=%s text=%s", msg.HTML, msg.Text)
	}
	if !strings.Contains(msg.Text, "Message <b>important</b>") {
		t.Errorf("version texte inattendu: %q", msg.Text)
	}
}

func TestEmailDelivery_DrainSkipsFutureAndDisabledWithoutProvider(t *testing.T) {
	seedEmailDeliveryFixtures(t, "del_email_future", "REPLY")
	// Une livraison pas encore disponible (availableAt dans le futur) ne part pas.
	if _, err := poolTest.Exec(context.Background(),
		`UPDATE "NotificationDelivery" SET "availableAt" = now() + interval '1 hour' WHERE id = 'del_email_future'`); err != nil {
		t.Fatal(err)
	}
	stub := &stubEmailProvider{name: "stub"}
	if sent, failed, err := drainNotificationEmailOutboxOnce(context.Background(), poolTest, stub, "", 50); err != nil || sent != 0 || failed != 0 {
		t.Fatalf("drain futur: sent=%d failed=%d err=%v, attendu 0/0/nil", sent, failed, err)
	}
	// Sans provider : no-op.
	seedEmailDeliveryFixtures(t, "del_email_noprov", "MENTION")
	if sent, failed, err := drainNotificationEmailOutboxOnce(context.Background(), poolTest, nil, "", 50); err != nil || sent != 0 || failed != 0 {
		t.Fatalf("drain sans provider: sent=%d failed=%d err=%v, attendu 0/0/nil", sent, failed, err)
	}
}
