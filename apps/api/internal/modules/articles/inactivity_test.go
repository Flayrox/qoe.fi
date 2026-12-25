package articles

import (
	"strings"
	"testing"
)

func TestSignVerifyBuildKeepURL(t *testing.T) {
	t.Setenv("NEWSLETTER_UNSUB_SECRET", "secret-de-test-articles-32-caracteres")
	const pubID = "pub_test_keep"
	const email = "Abonne@Example.com"

	sig := SignKeep(pubID, email)
	if sig == "" {
		t.Fatal("signature keep vide")
	}
	if !VerifyKeep(pubID, strings.ToLower(email), sig) {
		t.Fatal("la signature keep valide doit être vérifiée (casse d'email ignorée)")
	}
	// La signature de désinscription ne doit pas ouvrir le maintien d'abonnement.
	if VerifyKeep(pubID, email, SignUnsubscribe(pubID, email)) {
		t.Fatal("une signature de désinscription a été acceptée comme signature keep")
	}
	if VerifyKeep("other_pub", email, sig) || VerifyKeep(pubID, "other@example.com", sig) {
		t.Fatal("signature keep acceptée pour une autre publication ou adresse")
	}
	if !VerifyKeep(pubID, email, sig) {
		t.Fatal("signature keep valide refusée")
	}

	link := BuildKeepURL(pubID, email)
	if !strings.Contains(link, "/v1/newsletters/keep?") ||
		!strings.Contains(link, "pub=pub_test_keep") ||
		!strings.Contains(link, "email=abonne%40example.com") ||
		!strings.Contains(link, "sig="+sig) {
		t.Fatalf("lien keep inattendu : %q", link)
	}
}

func TestKeepFailClosedWithoutSecret(t *testing.T) {
	t.Setenv("NEWSLETTER_UNSUB_SECRET", "")
	if SignKeep("pub", "a@b.c") != "" || BuildKeepURL("pub", "a@b.c") != "" {
		t.Fatal("aucune signature ni URL ne doit être produite sans secret")
	}
	if VerifyKeep("pub", "a@b.c", "abc") {
		t.Fatal("une signature forgée ne doit jamais être valide sans secret")
	}
}
