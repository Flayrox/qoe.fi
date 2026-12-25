package workers

import (
	"context"
	"strconv"
	"strings"
	"testing"
)

type inactProvider struct {
	sent []EmailMessage
	fail bool
}

func (p *inactProvider) Name() string { return "inact-stub" }
func (p *inactProvider) Send(_ context.Context, msg EmailMessage) error {
	if p.fail {
		return errTestProviderDown
	}
	p.sent = append(p.sent, msg)
	return nil
}

type inactErr string

func (e inactErr) Error() string { return string(e) }

const errTestProviderDown = inactErr("provider down")

func seedInactivityTables(t *testing.T, ctx context.Context) {
	t.Helper()
	requirePool(t)
	t.Setenv("NEWSLETTER_UNSUB_SECRET", "secret-de-test-newsletters-32-caracteres")
	if _, err := poolTest.Exec(ctx, `TRUNCATE TABLE
		"ReadingSession", "EmailSuppression", "Subscriber", "Article", "Publisher", "User" CASCADE`); err != nil {
		t.Fatalf("truncate inactivity: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "Publisher" (id, type, name, slug, "createdAt", "updatedAt")
		VALUES ('pub_inact_1', 'PERSONAL', 'Veille Test', 'veille-test', now(), now())`); err != nil {
		t.Fatalf("publisher: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "User" (id, email, username, name, role, "createdAt", "updatedAt")
		VALUES
		  ('10000000-0000-0000-0000-0000000000c1', 'lecture@test.dev', 'lecture', 'Lecteur', 'user', now(), now()),
		  ('10000000-0000-0000-0000-0000000000c2', 'connecte@test.dev', 'connecte', 'Connecté', 'user', now(), now())`); err != nil {
		t.Fatalf("users: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		UPDATE "User" SET "lastSeenAt" = now() - interval '1 day' WHERE id = '10000000-0000-0000-0000-0000000000c2'`); err != nil {
		t.Fatalf("lastSeenAt: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "Article" (id, title, slug, content, "publisherId", "authorId", "updatedAt")
		VALUES ('art_inact_1', 'Article test', 'article-test-inact', '<p>x</p>', 'pub_inact_1',
		        '10000000-0000-0000-0000-0000000000c2', now())`); err != nil {
		t.Fatalf("article: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "ReadingSession" (id, "articleId", "userId", source, status, "createdAt")
		VALUES ('rs_inact_1', 'art_inact_1', '10000000-0000-0000-0000-0000000000c1', 'feed', 'READ_COMPLETE', now() - interval '1 day')`); err != nil {
		t.Fatalf("reading session: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "Subscriber" (id, email, "publisherId", "receiveArticles", "confirmedAt", "createdAt", "updatedAt", "userId")
		VALUES
		  ('sub_inact_dormant', 'dormant@test.dev', 'pub_inact_1', true, now() - interval '200 days', now() - interval '200 days', now(), NULL),
		  ('sub_inact_read', 'lecture@test.dev', 'pub_inact_1', true, now() - interval '200 days', now() - interval '200 days', now(), '10000000-0000-0000-0000-0000000000c1'),
		  ('sub_inact_seen', 'connecte@test.dev', 'pub_inact_1', true, now() - interval '200 days', now() - interval '200 days', now(), '10000000-0000-0000-0000-0000000000c2')`); err != nil {
		t.Fatalf("subscribers: %v", err)
	}
}

func TestInactivity_ReminderThenPause(t *testing.T) {
	ctx := context.Background()
	seedInactivityTables(t, ctx)
	stub := &inactProvider{}

	reminded, paused, failed, err := ProcessNewsletterInactivityOnce(ctx, poolTest, stub, "news@qoe.fi", 50)
	if err != nil {
		t.Fatalf("passe 1: %v", err)
	}
	if reminded != 1 || failed != 0 || paused != 0 {
		t.Fatalf("passe 1 = rappels %d pauses %d échecs %d, attendu 1/0/0", reminded, paused, failed)
	}
	if len(stub.sent) != 1 {
		t.Fatalf("messages envoyés = %d, attendu 1", len(stub.sent))
	}
	msg := stub.sent[0]
	if msg.To != "dormant@test.dev" {
		t.Fatalf("destinataire = %q", msg.To)
	}
	if msg.MessageType != "newsletter.inactivity_reminder" || !msg.IsBulk || msg.ListUnsubscribe == "" {
		t.Fatalf("en-têtes/message type inattendus: %+v", msg)
	}
	if !strings.Contains(msg.Subject, "Toujours intéressé") || !strings.Contains(msg.HTML, "/v1/newsletters/keep?") ||
		!strings.Contains(msg.HTML, "/v1/newsletters/unsubscribe?") || !strings.Contains(msg.Text, "/v1/newsletters/keep?") {
		t.Fatalf("contenu du rappel incomplet: subject=%q", msg.Subject)
	}
	if !strings.Contains(msg.HTML, "mise en pause") && !strings.Contains(msg.HTML, "mis en pause") {
		t.Fatalf("le rappel ne mentionne pas la pause automatique")
	}

	// Les abonnés actifs (lecture récente ou connexion récente) n'ont rien reçu.
	var reminderRead, reminderSeen *string
	_ = poolTest.QueryRow(ctx, `SELECT "inactivityReminderSentAt"::text FROM "Subscriber" WHERE id = 'sub_inact_read'`).Scan(&reminderRead)
	_ = poolTest.QueryRow(ctx, `SELECT "inactivityReminderSentAt"::text FROM "Subscriber" WHERE id = 'sub_inact_seen'`).Scan(&reminderSeen)
	if reminderRead != nil || reminderSeen != nil {
		t.Fatalf("rappel envoyé à un abonné actif: read=%v seen=%v", reminderRead, reminderSeen)
	}

	// Deuxième passe immédiate : idempotente, aucun doublon.
	reminded, paused, failed, err = ProcessNewsletterInactivityOnce(ctx, poolTest, stub, "news@qoe.fi", 50)
	if err != nil || reminded != 0 || paused != 0 || failed != 0 {
		t.Fatalf("passe 2 = %d/%d/%d err=%v, attendu 0/0/0", reminded, paused, failed, err)
	}
	if len(stub.sent) != 1 {
		t.Fatalf("un rappel a été renvoyé: %d messages", len(stub.sent))
	}

	// Le rappel date de 31 jours ; on ajoute un abonné ayant réagi depuis
	// (activité postérieure au rappel) et un abonné au rappel trop récent.
	if _, err := poolTest.Exec(ctx, `
		UPDATE "Subscriber" SET "inactivityReminderSentAt" = now() - interval '31 days' WHERE id = 'sub_inact_dormant'`); err != nil {
		t.Fatalf("age reminder: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "Subscriber" (id, email, "publisherId", "receiveArticles", "isPaused", "confirmedAt", "inactivityReminderSentAt", "lastActivityAt", "createdAt", "updatedAt")
		VALUES
		  ('sub_inact_reacted', 'reagit@test.dev', 'pub_inact_1', true, false, now() - interval '200 days', now() - interval '31 days', now() - interval '10 days', now() - interval '200 days', now()),
		  ('sub_inact_recent', 'recent@test.dev', 'pub_inact_1', true, false, now() - interval '200 days', now() - interval '10 days', NULL, now() - interval '200 days', now())`); err != nil {
		t.Fatalf("seed phase 2: %v", err)
	}

	reminded, paused, failed, err = ProcessNewsletterInactivityOnce(ctx, poolTest, stub, "news@qoe.fi", 50)
	if err != nil {
		t.Fatalf("passe 3: %v", err)
	}
	if reminded != 0 || paused != 1 || failed != 0 {
		t.Fatalf("passe 3 = rappels %d pauses %d échecs %d, attendu 0/1/0", reminded, paused, failed)
	}
	var receive, isPaused bool
	var pauseReason, pausedAt *string
	if err := poolTest.QueryRow(ctx, `
		SELECT "receiveArticles", "isPaused", "pauseReason", "pausedAt"::text
		FROM "Subscriber" WHERE id = 'sub_inact_dormant'`).Scan(&receive, &isPaused, &pauseReason, &pausedAt); err != nil {
		t.Fatalf("read dormant: %v", err)
	}
	if receive || !isPaused || pauseReason == nil || *pauseReason != "inactivity" || pausedAt == nil {
		t.Fatalf("pause incomplète: receive=%v paused=%v reason=%v pausedAt=%v", receive, isPaused, pauseReason, pausedAt)
	}
	for _, id := range []string{"sub_inact_reacted", "sub_inact_recent", "sub_inact_read", "sub_inact_seen"} {
		var rcv, p bool
		if err := poolTest.QueryRow(ctx, `SELECT "receiveArticles", "isPaused" FROM "Subscriber" WHERE id = $1`, id).Scan(&rcv, &p); err != nil {
			t.Fatalf("read %s: %v", id, err)
		}
		if !rcv || p {
			t.Fatalf("%s ne devait pas être mis en pause (receive=%v paused=%v)", id, rcv, p)
		}
	}
}

func TestInactivity_SendFailureRestoresReminder(t *testing.T) {
	ctx := context.Background()
	seedInactivityTables(t, ctx)
	stub := &inactProvider{fail: true}

	reminded, _, failed, err := ProcessNewsletterInactivityOnce(ctx, poolTest, stub, "news@qoe.fi", 10)
	if err != nil {
		t.Fatalf("passe échec: %v", err)
	}
	if reminded != 0 || failed != 1 {
		t.Fatalf("échec envoi = rappels %d échecs %d, attendu 0/1", reminded, failed)
	}
	var reminder *string
	_ = poolTest.QueryRow(ctx, `SELECT "inactivityReminderSentAt"::text FROM "Subscriber" WHERE id = 'sub_inact_dormant'`).Scan(&reminder)
	if reminder != nil {
		t.Fatal("la réclamation de rappel n'a pas été annulée après échec d'envoi")
	}

	stub.fail = false
	reminded, _, failed, err = ProcessNewsletterInactivityOnce(ctx, poolTest, stub, "news@qoe.fi", 10)
	if err != nil || reminded != 1 || failed != 0 {
		t.Fatalf("reprise = rappels %d échecs %d err=%v, attendu 1/0", reminded, failed, err)
	}
}

func TestInactivity_SuppressedSubscriberNotReminded(t *testing.T) {
	ctx := context.Background()
	seedInactivityTables(t, ctx)
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "EmailSuppression" (id, email, scope, "publisherId", reason, source)
		VALUES ('supp_inact_1', 'dormant@test.dev', 'publisher', 'pub_inact_1', 'unsubscribe', 'test')`); err != nil {
		t.Fatalf("suppression: %v", err)
	}
	stub := &inactProvider{}
	reminded, paused, failed, err := ProcessNewsletterInactivityOnce(ctx, poolTest, stub, "news@qoe.fi", 10)
	if err != nil {
		t.Fatalf("passe: %v", err)
	}
	if reminded != 0 || paused != 0 || failed != 0 {
		t.Fatalf("adresse supprimée = %d/%d/%d %v, attendu 0/0/0", reminded, paused, failed, err)
	}
	var reminder *string
	_ = poolTest.QueryRow(ctx, `SELECT "inactivityReminderSentAt"::text FROM "Subscriber" WHERE id = 'sub_inact_dormant'`).Scan(&reminder)
	if reminder != nil {
		t.Fatal("un rappel a été posé pour une adresse sous opposition")
	}
}

// TestInactivity_PlaceholdersDocumentation garde les seuils visibles et
// verrouille la valeur documentée (180 j / 30 j) dans le code.
func TestInactivity_Thresholds(t *testing.T) {
	if InactivityReminderAfterDays != 180 || InactivityPauseAfterDays != 30 {
		t.Fatal("seuils d'inactivité modifiés sans mise à jour de la politique documentée : " +
			strconv.Itoa(InactivityReminderAfterDays) + "/" + strconv.Itoa(InactivityPauseAfterDays))
	}
}
