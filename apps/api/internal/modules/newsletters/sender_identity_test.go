package newsletters

import (
	"context"
	"strings"
	"testing"

	"github.com/qoefi/api/internal/emailsender"
)

// L'adresse d'envoi est créée une fois, reste stable au renommage de la
// publication, et le pseudo d'une publication supprimée n'est jamais réattribué.
func TestSenderIdentity_FixeEtJamaisReattribue(t *testing.T) {
	ctx := context.Background()
	seedNewsletterEnv(t, ctx)
	svc := newTestService()

	first, err := svc.SenderIdentity(ctx, ownerID, pubID)
	if err != nil {
		t.Fatalf("SenderIdentity: %v", err)
	}
	if !strings.HasSuffix(first.Address, "@"+emailsender.DefaultDomain) {
		t.Fatalf("adresse = %q, attendu @%s", first.Address, emailsender.DefaultDomain)
	}
	if first.LocalPart == "" || first.Address != first.LocalPart+"@"+emailsender.DefaultDomain {
		t.Fatalf("adresse incohérente : %+v", first)
	}
	if emailsender.IsReserved(first.LocalPart) {
		t.Fatalf("pseudo réservé attribué : %q", first.LocalPart)
	}

	// Renommer la publication ne change pas l'adresse.
	if _, err := poolTest.Exec(ctx,
		`UPDATE "Publisher" SET name = 'Nouveau Nom' WHERE id = $1`, pubID); err != nil {
		t.Fatalf("renommage: %v", err)
	}
	again, err := svc.SenderIdentity(ctx, ownerID, pubID)
	if err != nil {
		t.Fatalf("SenderIdentity après renommage: %v", err)
	}
	if again.LocalPart != first.LocalPart {
		t.Fatalf("renommage : pseudo changé (%q -> %q)", first.LocalPart, again.LocalPart)
	}

	// Suppression de la publication : le pseudo reste réservé (retired).
	if _, err := poolTest.Exec(ctx, `DELETE FROM "Publisher" WHERE id = $1`, pubID); err != nil {
		t.Fatalf("suppression publication: %v", err)
	}
	var status string
	if err := poolTest.QueryRow(ctx,
		`SELECT status FROM "EmailSenderIdentity" WHERE "localPart" = $1`, first.LocalPart).Scan(&status); err != nil {
		t.Fatalf("identité après suppression: %v", err)
	}
	if status != "retired" {
		t.Fatalf("statut après suppression = %q, attendu retired", status)
	}

	// Une nouvelle publication reçoit un autre pseudo.
	const otherPub = "pub_newsletter_002"
	if _, err := poolTest.Exec(ctx,
		`INSERT INTO "Publisher" (id, type, name, slug, "createdAt", "updatedAt")
		 VALUES ($1, 'PERSONAL', 'Autre Pub', 'autre-pub', now(), now())`, otherPub); err != nil {
		t.Fatalf("publication 2: %v", err)
	}
	local2, err := svc.EnsureSenderIdentity(ctx, otherPub)
	if err != nil {
		t.Fatalf("EnsureSenderIdentity autre publication: %v", err)
	}
	if local2 == first.LocalPart {
		t.Fatalf("pseudo réattribué après suppression : %q", local2)
	}
}
