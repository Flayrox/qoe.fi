package newsletters

import (
	"context"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	db "github.com/qoefi/api/internal/database"
	"github.com/qoefi/api/internal/testutil"
)

var poolTest *pgxpool.Pool

func TestMain(m *testing.M) {
	poolTest = testutil.MustPoolMain()
	code := m.Run()
	if poolTest != nil {
		testutil.Cleanup()
	}
	os.Exit(code)
}

// requirePool échoue si le PostgreSQL de test est absent : aucun skip.
func requirePool(t *testing.T) {
	t.Helper()
	if poolTest == nil {
		t.Fatal("PostgreSQL de test indisponible : lancez `pnpm db:local:start` à la racine du dépôt")
	}
}

const (
	ownerID  = "00000000-0000-0000-0000-0000000000b1"
	stranger = "00000000-0000-0000-0000-0000000000b2"
	pubID    = "pub_newsletter_001"
)

func seedNewsletterEnv(t *testing.T, ctx context.Context) {
	requirePool(t)
	t.Helper()
	// Secret de signature de désinscription : plus de repli public, les tests
	// qui signent doivent le fournir.
	t.Setenv("NEWSLETTER_UNSUB_SECRET", "secret-de-test-newsletters-32-caracteres")
	// ⚠️ SubscriptionGrant compte : TestNewsletterSend_ProRequired en insère un
	// pour prouver l'envoi Pro. Sans ce TRUNCATE, l'octroi survit à la fin du
	// test et la garde PRO ne s'applique plus au run suivant (le test ne passait
	// qu'une fois par base — visible en mode base partagée, `-p 1`).
	if _, err := poolTest.Exec(ctx, `TRUNCATE "NewsletterIssue", "NewsletterDelivery", "Subscriber", "SubscriptionGrant", "User", "Publisher", "EmailSuppression" CASCADE`); err != nil {
		t.Fatalf("truncate: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `INSERT INTO "Publisher" (id, type, name, slug, "createdAt", "updatedAt") VALUES ($1, 'PERSONAL', 'Pub Test', 'pub-test', now(), now())`, pubID); err != nil {
		t.Fatalf("publication: %v", err)
	}
	// L'owner porte la publication (contrainte unique sur User.publisherId) ;
	// l'étranger n'en a pas → non-owner.
	if _, err := poolTest.Exec(ctx, `INSERT INTO "User" (id, email, username, name, role, "publisherId", "createdAt", "updatedAt") VALUES ($1, $2, $3, $4, 'creator', $5, now(), now())`, ownerID, "owner@test.dev", "owner", "Owner", pubID); err != nil {
		t.Fatalf("user owner: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `INSERT INTO "User" (id, email, username, name, role, "createdAt", "updatedAt") VALUES ($1, $2, $3, $4, 'creator', now(), now())`, stranger, "stranger@test.dev", "stranger", "Stranger"); err != nil {
		t.Fatalf("user stranger: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `INSERT INTO "Subscriber" (id, email, "publisherId", "receiveArticles", "updatedAt") VALUES ('sub_1', 'reader@test.dev', $1, true, now()), ('sub_2', 'reader2@test.dev', $1, true, now()), ('sub_3', 'optout@test.dev', $1, false, now())`, pubID); err != nil {
		t.Fatalf("subscribers: %v", err)
	}
}

func newTestService() *Service {
	return NewService(db.New(poolTest), nil)
}

func TestNewsletterLifecycle(t *testing.T) {
	ctx := context.Background()
	seedNewsletterEnv(t, ctx)
	svc := newTestService()

	// Création d'un brouillon.
	issue, err := svc.CreateDraft(ctx, ownerID, CreateInput{
		PublisherID: pubID,
		Subject:     "Ma première newsletter",
		PreviewText: "Un aperçu",
		Html:        "<h1>Bonjour</h1>",
	})
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	if issue.Status != "DRAFT" {
		t.Fatalf("status = %s, attendu DRAFT", issue.Status)
	}

	// Liste.
	items, err := svc.ListIssues(ctx, ownerID, "")
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if len(items) != 1 || items[0].Subject != "Ma première newsletter" {
		t.Fatalf("list = %+v", items)
	}

	// Mise à jour du brouillon.
	updated, err := svc.UpdateDraft(ctx, ownerID, issue.ID, CreateInput{
		PublisherID: pubID,
		Subject:     "Sujet corrigé",
		Html:        "<h1>Bonjour</h1><p>Mise à jour</p>",
	})
	if err != nil || updated.Subject != "Sujet corrigé" {
		t.Fatalf("update: %v (%+v)", err, updated)
	}

	// Envoi → SENDING.
	if err := svc.Send(ctx, ownerID, issue.ID); err != nil {
		t.Fatalf("send: %v", err)
	}
	items, _ = svc.ListIssues(ctx, ownerID, pubID)
	if items[0].Status != "SENDING" {
		t.Fatalf("status après send = %s, attendu SENDING", items[0].Status)
	}

	// Anti-spam « brouillon/publier » : un second envoi est refusé (l'issue
	// n'est plus DRAFT) — pas de double envoi possible.
	if err := svc.Send(ctx, ownerID, issue.ID); !errors.Is(err, errNotDraft) {
		t.Fatalf("second send = %v, attendu errNotDraft", err)
	}
}

func TestNewsletterOwnershipAndValidation(t *testing.T) {
	ctx := context.Background()
	seedNewsletterEnv(t, ctx)
	svc := newTestService()

	// Non-owner → refusé.
	if _, err := svc.CreateDraft(ctx, stranger, CreateInput{
		PublisherID: pubID, Subject: "S", Html: "<p>H</p>",
	}); !errors.Is(err, errForbidden) {
		t.Fatalf("create par étranger = %v, attendu errForbidden", err)
	}

	// Owner sans publisherId → résolu via User.publisherId.
	issue, err := svc.CreateDraft(ctx, ownerID, CreateInput{
		Subject: "Sans publisherId", Html: "<p>OK</p>",
	})
	if err != nil {
		t.Fatalf("create sans publisherId: %v", err)
	}
	if issue.PublisherID != pubID {
		t.Fatalf("publisherId = %s, attendu %s", issue.PublisherID, pubID)
	}

	// Champs manquants → erreur.
	if _, err := svc.CreateDraft(ctx, ownerID, CreateInput{PublisherID: pubID}); err == nil {
		t.Fatal("create sans contenu = nil, attendu erreur")
	}

	// Issue inexistante → errNotFound.
	if err := svc.DeleteDraft(ctx, ownerID, "nope"); !errors.Is(err, errNotFound) {
		t.Fatalf("delete inexistante = %v, attendu errNotFound", err)
	}
}

func TestNewsletterUnsubscribe(t *testing.T) {
	ctx := context.Background()
	seedNewsletterEnv(t, ctx)
	svc := newTestService()
	svc.SetPool(poolTest)

	// L'abonné reçoit les articles (receiveArticles=true)…
	var before bool
	_ = poolTest.QueryRow(ctx, `SELECT "receiveArticles" FROM "Subscriber" WHERE id='sub_1'`).Scan(&before)
	if !before {
		t.Fatal("sub_1 devrait recevoir les articles")
	}

	if err := svc.Unsubscribe(ctx, pubID, "reader@test.dev"); err != nil {
		t.Fatalf("unsubscribe: %v", err)
	}

	var after bool
	_ = poolTest.QueryRow(ctx, `SELECT "receiveArticles" FROM "Subscriber" WHERE id='sub_1'`).Scan(&after)
	if after {
		t.Fatal("sub_1 ne devrait plus recevoir les articles")
	}

	// Opposition durable : la désinscription entre dans EmailSuppression
	// (scope publisher) pour bloquer les envois suivants.
	var reason string
	if err := poolTest.QueryRow(ctx, `
		SELECT reason FROM "EmailSuppression"
		WHERE LOWER(email) = LOWER($1) AND scope = 'publisher' AND "publisherId" = $2`,
		"reader@test.dev", pubID).Scan(&reason); err != nil {
		t.Fatalf("ligne EmailSuppression absente après désinscription: %v", err)
	}
	if reason != "unsubscribe" {
		t.Errorf("raison suppression = %q, attendu unsubscribe", reason)
	}

	// Champs vides → erreur explicite.
	if err := svc.Unsubscribe(ctx, "", "reader@test.dev"); err == nil {
		t.Fatal("unsubscribe sans publisherId = nil, attendu erreur")
	}
	if err := svc.Unsubscribe(ctx, pubID, ""); err == nil {
		t.Fatal("unsubscribe sans email = nil, attendu erreur")
	}
}

// TestNewsletterDraftEdgeCases — brouillon : update/send hors DRAFT refusés,
// update avec contenu vide refusé, issue étrangère refusée.
func TestNewsletterDraftEdgeCases(t *testing.T) {
	ctx := context.Background()
	seedNewsletterEnv(t, ctx)
	svc := newTestService()

	issue, err := svc.CreateDraft(ctx, ownerID, CreateInput{
		PublisherID: pubID, Subject: "Edge", Html: "<p>E</p>",
	})
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	// Update avec contenu vide → erreur.
	if _, err := svc.UpdateDraft(ctx, ownerID, issue.ID, CreateInput{
		PublisherID: pubID, Subject: "X", Html: "",
	}); err == nil {
		t.Fatal("update sans html = nil, attendu erreur")
	}
	// Update d'une issue inexistante → errNotFound.
	if _, err := svc.UpdateDraft(ctx, ownerID, "nope", CreateInput{
		PublisherID: pubID, Subject: "X", Html: "<p>Y</p>",
	}); !errors.Is(err, errNotFound) {
		t.Fatalf("update inexistante = %v, attendu errNotFound", err)
	}
	// Update par l'étranger → errForbidden.
	if _, err := svc.UpdateDraft(ctx, stranger, issue.ID, CreateInput{
		PublisherID: pubID, Subject: "X", Html: "<p>Y</p>",
	}); !errors.Is(err, errForbidden) {
		t.Fatalf("update étranger = %v, attendu errForbidden", err)
	}
	// Delete par l'étranger → errForbidden.
	if err := svc.DeleteDraft(ctx, stranger, issue.ID); !errors.Is(err, errForbidden) {
		t.Fatalf("delete étranger = %v, attendu errForbidden", err)
	}

	// Envoi puis update (plus DRAFT) → errNotDraft.
	if err := svc.Send(ctx, ownerID, issue.ID); err != nil {
		t.Fatalf("send: %v", err)
	}
	if _, err := svc.UpdateDraft(ctx, ownerID, issue.ID, CreateInput{
		PublisherID: pubID, Subject: "X", Html: "<p>Y</p>",
	}); !errors.Is(err, errNotDraft) {
		t.Fatalf("update après send = %v, attendu errNotDraft", err)
	}
	if err := svc.DeleteDraft(ctx, ownerID, issue.ID); !errors.Is(err, errNotDraft) {
		t.Fatalf("delete après send = %v, attendu errNotDraft", err)
	}
}

func TestNewsletterFailedRetry(t *testing.T) {
	ctx := context.Background()
	seedNewsletterEnv(t, ctx)
	svc := newTestService()

	issue, err := svc.CreateDraft(ctx, ownerID, CreateInput{
		PublisherID: pubID,
		Subject:     "Sujet initial",
		Html:        "<p>Texte</p>",
	})
	if err != nil {
		t.Fatalf("create draft: %v", err)
	}

	// Simule un échec d'envoi (issue marquée FAILED).
	if _, err := db.New(poolTest).FinishNewsletterIssue(ctx, db.FinishNewsletterIssueParams{
		ID:              issue.ID,
		Status:          "FAILED",
		SentCount:       0,
		FailedCount:     1,
		TotalRecipients: 1,
	}); err != nil {
		t.Fatalf("finish issue as failed: %v", err)
	}

	// 1. Modification d'une issue FAILED permise.
	updated, err := svc.UpdateDraft(ctx, ownerID, issue.ID, CreateInput{
		PublisherID: pubID,
		Subject:     "Sujet corrigé",
		Html:        "<p>Texte corrigé</p>",
	})
	if err != nil {
		t.Fatalf("update failed issue: %v", err)
	}
	if updated.Subject != "Sujet corrigé" {
		t.Fatalf("subject = %q, want 'Sujet corrigé'", updated.Subject)
	}

	// 2. Renvoi d'une issue FAILED permis (repasse en SENDING).
	if err := svc.Send(ctx, ownerID, issue.ID); err != nil {
		t.Fatalf("retry send failed issue: %v", err)
	}
	items, err := svc.ListIssues(ctx, ownerID, pubID)
	if err != nil || len(items) == 0 {
		t.Fatalf("list issues: %v", err)
	}
	if items[0].Status != "SENDING" {
		t.Fatalf("status après renvoi = %s, attendu SENDING", items[0].Status)
	}
}

func TestNewsletterSend_ProRequired(t *testing.T) {
	ctx := context.Background()
	seedNewsletterEnv(t, ctx)

	svc := newTestService()
	svc.SetPool(poolTest)

	issue, err := svc.CreateDraft(ctx, ownerID, CreateInput{
		PublisherID: pubID,
		Subject:     "Broadcast sans Pro",
		Html:        "<p>Texte</p>",
	})
	if err != nil {
		t.Fatalf("create draft: %v", err)
	}

	// 1. Sans droit Pro → errProRequired.
	if err := svc.Send(ctx, ownerID, issue.ID); !errors.Is(err, errProRequired) {
		t.Fatalf("send sans pro = %v, attendu errProRequired", err)
	}

	// 2. Avec octroi Pro effectif sur la publication → succès.
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "SubscriptionGrant" (id, "subjectType", "subjectId", plan, "startsAt", "grantedBy", note)
		VALUES ('grant_pro_test', 'publisher', $1, 'pro', now() - INTERVAL '1 hour', 'test', 'test pro grant')
	`, pubID); err != nil {
		t.Fatalf("grant pro: %v", err)
	}

	// 3. Première newsletter de la publication : sans revue humaine, refus.
	if err := svc.Send(ctx, ownerID, issue.ID); !errors.Is(err, errReviewRequired) {
		t.Fatalf("send avant validation = %v, attendu errReviewRequired", err)
	}
	// 4. Validation par un humain (admin) → envoi possible.
	if _, err := poolTest.Exec(ctx, `UPDATE "NewsletterIssue" SET "reviewStatus" = 'approved', "reviewedAt" = now(), "reviewNote" = 'ok test' WHERE id = $1`, issue.ID); err != nil {
		t.Fatalf("approve issue: %v", err)
	}
	if err := svc.Send(ctx, ownerID, issue.ID); err != nil {
		t.Fatalf("send avec pro et validation: %v", err)
	}
}

type stubMFA struct {
	verified bool
	err      error
}

func (s stubMFA) HasVerifiedMFA(context.Context, string) (bool, error) {
	return s.verified, s.err
}

// TestNewsletterSend_RequiresMFA — la 2FA du compte est exigée avant l'envoi
// (et avant la programmation) ; sans facteur vérifié, refus explicite.
func TestNewsletterSend_RequiresMFA(t *testing.T) {
	ctx := context.Background()
	seedNewsletterEnv(t, ctx)
	svc := newTestService()
	svc.SetPool(poolTest)
	if _, err := poolTest.Exec(ctx, `
		INSERT INTO "SubscriptionGrant" (id, "subjectType", "subjectId", plan, "startsAt", "grantedBy", note)
		VALUES ('grant_mfa_test', 'publisher', $1, 'pro', now() - INTERVAL '1 hour', 'test', 'test pro grant')
	`, pubID); err != nil {
		t.Fatalf("grant pro: %v", err)
	}
	issue, err := svc.CreateDraft(ctx, ownerID, CreateInput{
		PublisherID: pubID, Subject: "Sans 2FA", Html: "<p>Texte</p>",
	})
	if err != nil {
		t.Fatalf("create draft: %v", err)
	}
	if _, err := poolTest.Exec(ctx, `UPDATE "NewsletterIssue" SET "reviewStatus" = 'approved' WHERE id = $1`, issue.ID); err != nil {
		t.Fatalf("approve issue: %v", err)
	}

	svc.SetMFAVerifier(stubMFA{verified: false})
	if err := svc.Send(ctx, ownerID, issue.ID); !errors.Is(err, errMFARequired) {
		t.Fatalf("send sans 2FA = %v, attendu errMFARequired", err)
	}
	if _, err := svc.Schedule(ctx, ownerID, issue.ID, time.Now().UTC().Add(24*time.Hour)); !errors.Is(err, errMFARequired) {
		t.Fatalf("schedule sans 2FA = %v, attendu errMFARequired", err)
	}

	svc.SetMFAVerifier(stubMFA{verified: true})
	if err := svc.Send(ctx, ownerID, issue.ID); err != nil {
		t.Fatalf("send avec 2FA: %v", err)
	}
}
