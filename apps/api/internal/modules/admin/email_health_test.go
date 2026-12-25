package admin

import (
	"context"
	"errors"
	"math"
	"testing"

	"github.com/qoefi/api/internal/adminauthz"
)

func TestEmailAlertLevelThresholds(t *testing.T) {
	if got := emailAlertLevel(0.0199, EmailBounceWarningThreshold, EmailBounceCriticalThreshold); got != "none" {
		t.Errorf("rebond sous le seuil = %q, attendu none", got)
	}
	if got := emailAlertLevel(0.02, EmailBounceWarningThreshold, EmailBounceCriticalThreshold); got != "none" {
		t.Errorf("seuil exact = %q, attendu none", got)
	}
	if got := emailAlertLevel(0.0201, EmailBounceWarningThreshold, EmailBounceCriticalThreshold); got != "warning" {
		t.Errorf("rebond au-dessus du seuil = %q, attendu warning", got)
	}
	if got := emailAlertLevel(0.0501, EmailBounceWarningThreshold, EmailBounceCriticalThreshold); got != "critical" {
		t.Errorf("rebond critique = %q, attendu critical", got)
	}
	if got := emailAlertLevel(0.0011, EmailComplaintWarningThreshold, EmailComplaintCriticalThreshold); got != "warning" {
		t.Errorf("plainte au-dessus du seuil = %q, attendu warning", got)
	}
	if got := emailAlertLevel(0.0031, EmailComplaintWarningThreshold, EmailComplaintCriticalThreshold); got != "critical" {
		t.Errorf("plainte critique = %q, attendu critical", got)
	}
}

func TestComputeEmailHealthRates(t *testing.T) {
	bounce, complaint := computeEmailHealthRates(100, 2, 2, 1)
	if math.Abs(bounce-0.038095) > 1e-5 {
		t.Errorf("bounce = %v, attendu ~0.038095", bounce)
	}
	if math.Abs(complaint-0.009524) > 1e-5 {
		t.Errorf("complaint = %v, attendu ~0.009524", complaint)
	}
	if b, c := computeEmailHealthRates(0, 0, 0, 0); b != 0 || c != 0 {
		t.Errorf("sans événement = (%v, %v), attendu (0, 0)", b, c)
	}
	if got := FormatEmailHealthRate(0.032); got != "3,20" {
		t.Errorf("format pourcentage = %q, attendu 3,20", got)
	}
}

func TestEmailHealth_WithoutPoolIsDegraded(t *testing.T) {
	svc := &Service{}
	if _, err := svc.GetEmailHealth(context.Background()); err == nil {
		t.Fatal("GetEmailHealth sans pool doit échouer explicitement")
	}
	if _, _, err := svc.ListEmailSuppressions(context.Background(), 10, 0, ""); err == nil {
		t.Fatal("ListEmailSuppressions sans pool doit échouer explicitement")
	}
	if _, err := svc.RemoveEmailSuppression(context.Background(), adminAdminID, "a@test.dev", "motif valide"); err == nil {
		t.Fatal("RemoveEmailSuppression sans pool doit échouer explicitement")
	}
}

func TestEmailHealth_SummaryListAndRemove(t *testing.T) {
	ctx := context.Background()
	seedAdmin(t, ctx)
	svc := newTestService()
	email := "sante-email-test@test.dev"
	other := "sante-email-other@test.dev"
	cleanup := func() {
		_, _ = poolTest.Exec(ctx, `DELETE FROM "EmailDeliverabilityEvent" WHERE LOWER(email) LIKE 'sante-email-%'`)
		_, _ = poolTest.Exec(ctx, `DELETE FROM "EmailSuppression" WHERE LOWER(email) IN ($1, $2)`, email, other)
		_, _ = poolTest.Exec(ctx, `DELETE FROM "Subscriber" WHERE id = 'sub_health_paused'`)
		_, _ = poolTest.Exec(ctx, `DELETE FROM "NotificationDelivery" WHERE id = 'del_health_sent'`)
		_, _ = poolTest.Exec(ctx, `DELETE FROM "Notification" WHERE id = 'notif_health'`)
		_, _ = poolTest.Exec(ctx, `DELETE FROM "AdminAuditLog" WHERE action = 'email.suppression.remove' AND "targetId" = $1`, email)
	}
	cleanup()
	defer cleanup()

	// Événements des 30 derniers jours : 10 livrés, 2 rebonds durs, 1 rebond
	// mou, 0 plainte ; un vieux rebond hors fenêtre ne doit pas compter.
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "EmailDeliverabilityEvent" (id, email, "eventType", "occurredAt")
		SELECT 'evt_health_del_' || g, $1, 'delivered', now() - (g || ' days')::interval
		FROM generate_series(1, 10) g
	`, email); err != nil {
		t.Fatalf("seed delivered: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "EmailDeliverabilityEvent" (id, email, "eventType", "occurredAt")
		VALUES ('evt_health_hard_1', $1, 'hard_bounce', now() - interval '2 days'),
		       ('evt_health_hard_2', $1, 'hard_bounce', now() - interval '3 days'),
		       ('evt_health_soft_1', $1, 'soft_bounce', now() - interval '4 days'),
		       ('evt_health_old', $1, 'hard_bounce', now() - interval '45 days')
	`, email); err != nil {
		t.Fatalf("seed bounces: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "Subscriber" (id, email, "publisherId", "receiveArticles", "isPaused",
			"pausedAt", "pauseReason", "updatedAt")
		VALUES ('sub_health_paused', $1, 'pub_adm_001', false, true, now(), 'inactivity', now())
	`, email); err != nil {
		t.Fatalf("seed paused: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "Notification" (id, "recipientId", "senderId", type, "createdAt")
		VALUES ('notif_health', $1, $2, 'LIKE', now())
	`, adminAdminID, adminCreator); err != nil {
		t.Fatalf("seed notification: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "NotificationDelivery" (id, "notificationId", channel, status, recipient,
			attempts, "sentAt", "dedupeKey", "createdAt", "updatedAt")
		VALUES ('del_health_sent', 'notif_health', 'EMAIL', 'SENT', $1, 1, now(), 'health:email', now(), now())
	`, email); err != nil {
		t.Fatalf("seed sent: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "EmailSuppression" (id, email, scope, "publisherId", reason, source)
		VALUES ('supp_health_global', $1, 'global', NULL, 'hard_bounce', 'test'),
		       ('supp_health_pub', $1, 'publisher', 'pub_adm_001', 'unsubscribe', 'test'),
		       ('supp_health_other', $2, 'global', NULL, 'complaint', 'test')
	`, email, other); err != nil {
		t.Fatalf("seed suppression: %v", err)
	}

	health, err := svc.GetEmailHealth(ctx)
	if err != nil {
		t.Fatalf("GetEmailHealth: %v", err)
	}
	if health.WindowDays != EmailHealthWindowDays || health.WindowStart == "" {
		t.Errorf("fenêtre inattendue: %+v", health)
	}
	if health.Sent < 1 {
		t.Errorf("envois = %d, attendu au moins 1", health.Sent)
	}
	if health.Delivered != 10 || health.HardBounces != 2 || health.SoftBounces != 1 || health.Complaints != 0 {
		t.Errorf("compteurs délivrabilité = %+v", health)
	}
	// 3 rebonds sur 13 événements = 23,08 % ; 0 plainte.
	if math.Abs(health.BounceRate-0.230769) > 1e-5 {
		t.Errorf("taux de rebond = %v, attendu ~0.230769", health.BounceRate)
	}
	if health.ComplaintRate != 0 {
		t.Errorf("taux de plainte = %v, attendu 0", health.ComplaintRate)
	}
	if health.BounceAlert != "critical" || health.ComplaintAlert != "none" {
		t.Errorf("alertes = %q/%q, attendu critical/none", health.BounceAlert, health.ComplaintAlert)
	}
	if health.PausedSubscribers < 1 {
		t.Errorf("abonnés en pause = %d, attendu au moins 1", health.PausedSubscribers)
	}
	if health.SuppressedAddresses < 2 || health.SuppressedRows < 3 {
		t.Errorf("suppression = %d adresses / %d lignes, attendu au moins 2/3", health.SuppressedAddresses, health.SuppressedRows)
	}

	items, total, err := svc.ListEmailSuppressions(ctx, 50, 0, email)
	if err != nil {
		t.Fatalf("ListEmailSuppressions: %v", err)
	}
	if total != 2 || len(items) != 2 {
		t.Fatalf("suppressions filtrées = %d (total %d), attendu 2", len(items), total)
	}
	reasons := map[string]bool{}
	for _, it := range items {
		reasons[it.Reason] = true
		if it.Email != email || it.CreatedAt == "" {
			t.Errorf("ligne suppression inattendue: %+v", it)
		}
	}
	if !reasons["hard_bounce"] || !reasons["unsubscribe"] {
		t.Errorf("raisons manquantes: %+v", reasons)
	}
	otherItems, otherTotal, err := svc.ListEmailSuppressions(ctx, 50, 0, other)
	if err != nil {
		t.Fatalf("ListEmailSuppressions(other): %v", err)
	}
	if otherTotal != 1 || len(otherItems) != 1 || otherItems[0].Reason != "complaint" {
		t.Fatalf("filtre autre adresse = %d/%d: %+v", len(otherItems), otherTotal, otherItems)
	}

	// Motif vide ou trop court : refus, rien n'est supprimé.
	if _, err := svc.RemoveEmailSuppression(ctx, adminAdminID, email, "  "); !errors.Is(err, errInvalidSuppressionRemoval) {
		t.Errorf("motif vide err=%v, attendu errInvalidSuppressionRemoval", err)
	}
	if _, ok := suppressionExists(t, ctx, email); !ok {
		t.Fatal("l'adresse ne doit pas être retirée sans motif valide")
	}

	removed, err := svc.RemoveEmailSuppression(ctx, adminAdminID, email, "Adresse vérifiée par le support")
	if err != nil {
		t.Fatalf("RemoveEmailSuppression: %v", err)
	}
	if removed != 2 {
		t.Errorf("lignes retirées = %d, attendu 2", removed)
	}
	if _, ok := suppressionExists(t, ctx, email); ok {
		t.Fatal("les entrées de l'adresse doivent être supprimées")
	}
	if _, ok := suppressionExists(t, ctx, other); !ok {
		t.Fatal("les autres adresses ne doivent pas être touchées")
	}
	if _, err := svc.RemoveEmailSuppression(ctx, adminAdminID, email, "déjà retirée"); !errors.Is(err, errSuppressionNotFound) {
		t.Errorf("second retrait err=%v, attendu errSuppressionNotFound", err)
	}

	var action, capability, reason, target string
	if err := poolTest.QueryRow(ctx, `
		SELECT action, COALESCE(capability, ''), COALESCE(reason, ''), COALESCE("targetId", '')
		FROM "AdminAuditLog"
		WHERE action = 'email.suppression.remove' AND "targetId" = $1
		ORDER BY "createdAt" DESC LIMIT 1
	`, email).Scan(&action, &capability, &reason, &target); err != nil {
		t.Fatalf("audit: %v", err)
	}
	if capability != string(adminauthz.SubscriptionsWrite) || reason != "Adresse vérifiée par le support" || target != email {
		t.Errorf("audit inattendu: action=%q capability=%q reason=%q target=%q", action, capability, reason, target)
	}
}

func suppressionExists(t *testing.T, ctx context.Context, email string) (int, bool) {
	t.Helper()
	var count int
	if err := poolTest.QueryRow(ctx, `SELECT COUNT(*)::int FROM "EmailSuppression" WHERE LOWER(email) = LOWER($1)`, email).Scan(&count); err != nil {
		t.Fatalf("count suppression: %v", err)
	}
	return count, count > 0
}

func TestPlatformSLOEmailAlerts(t *testing.T) {
	ctx := context.Background()
	seedAdmin(t, ctx)
	svc := newTestService()
	resetEvents := func() {
		if _, err := poolTest.Exec(ctx, `DELETE FROM "EmailDeliverabilityEvent"`); err != nil {
			t.Fatalf("clean events: %v", err)
		}
	}
	resetEvents()
	defer resetEvents()

	// 1 rebond dur pour 10 livrés = 9,09 % → alerte critique.
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "EmailDeliverabilityEvent" (id, email, "eventType", "occurredAt")
		SELECT 'slo_health_del_' || g, 'slo-health@test.dev', 'delivered', now() - interval '1 day'
		FROM generate_series(1, 10) g
	`); err != nil {
		t.Fatalf("seed delivered: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "EmailDeliverabilityEvent" (id, email, "eventType", "occurredAt")
		VALUES ('slo_health_hard', 'slo-health@test.dev', 'hard_bounce', now() - interval '1 day')
	`); err != nil {
		t.Fatalf("seed hard: %v", err)
	}
	report := svc.GetPlatformSLOReport(ctx)
	if alertByID(report, "alert-email-bounce-critical") == nil {
		t.Fatalf("alerte critique de rebond absente: %+v", report.Alerts)
	}
	emailSurface := surfaceByID(report, "email_deliverability")
	if emailSurface == nil || emailSurface.Status != SLOCritical {
		t.Fatalf("surface e-mail attendue critique: %+v", emailSurface)
	}

	// 1 rebond dur pour 20 livrés = 4,76 % → alerte warning, pas critique.
	resetEvents()
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "EmailDeliverabilityEvent" (id, email, "eventType", "occurredAt")
		SELECT 'slo_health_del_' || g, 'slo-health@test.dev', 'delivered', now() - interval '1 day'
		FROM generate_series(1, 20) g
	`); err != nil {
		t.Fatalf("seed delivered: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "EmailDeliverabilityEvent" (id, email, "eventType", "occurredAt")
		VALUES ('slo_health_hard', 'slo-health@test.dev', 'hard_bounce', now() - interval '1 day')
	`); err != nil {
		t.Fatalf("seed hard: %v", err)
	}
	report = svc.GetPlatformSLOReport(ctx)
	if alertByID(report, "alert-email-bounce-rate") == nil {
		t.Fatalf("alerte warning de rebond absente: %+v", report.Alerts)
	}
	if alertByID(report, "alert-email-bounce-critical") != nil {
		t.Fatalf("alerte critique inattendue sous le seuil critique: %+v", report.Alerts)
	}
	if emailSurface = surfaceByID(report, "email_deliverability"); emailSurface == nil || emailSurface.Status != SLOWarning {
		t.Fatalf("surface e-mail attendue en warning: %+v", emailSurface)
	}

	// 2 plaintes pour 1 000 livrés = 0,2 % → alerte warning de plainte.
	resetEvents()
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "EmailDeliverabilityEvent" (id, email, "eventType", "occurredAt")
		SELECT 'slo_health_del_' || g, 'slo-health@test.dev', 'delivered', now() - interval '1 day'
		FROM generate_series(1, 1000) g
	`); err != nil {
		t.Fatalf("seed delivered: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "EmailDeliverabilityEvent" (id, email, "eventType", "occurredAt")
		VALUES ('slo_health_c1', 'slo-health@test.dev', 'complaint', now() - interval '1 day'),
		       ('slo_health_c2', 'slo-health@test.dev', 'complaint', now() - interval '1 day')
	`); err != nil {
		t.Fatalf("seed complaints: %v", err)
	}
	report = svc.GetPlatformSLOReport(ctx)
	if alertByID(report, "alert-email-complaints") == nil {
		t.Fatalf("alerte warning de plainte absente: %+v", report.Alerts)
	}
}

func alertByID(report *PlatformSLOReport, id string) *PlatformAlert {
	for i := range report.Alerts {
		if report.Alerts[i].ID == id {
			return &report.Alerts[i]
		}
	}
	return nil
}

func surfaceByID(report *PlatformSLOReport, id string) *SLOSurface {
	for i := range report.Surfaces {
		if report.Surfaces[i].ID == id {
			return &report.Surfaces[i]
		}
	}
	return nil
}
