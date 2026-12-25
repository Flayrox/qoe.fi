package articles

import (
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgtype"
	db "github.com/qoefi/api/internal/database"
)

func TestSignAndVerifyUnsubscribe(t *testing.T) {
	t.Setenv("NEWSLETTER_UNSUB_SECRET", "secret-de-test-articles-32-caracteres")
	pubID := "pub_test_123"
	email := "user@example.com"

	sig := SignUnsubscribe(pubID, email)
	if sig == "" {
		t.Fatal("signature vide")
	}

	if !VerifyUnsubscribe(pubID, email, sig) {
		t.Fatal("la signature valide doit être vérifiée")
	}

	// Insensible à la casse de l'email
	if !VerifyUnsubscribe(pubID, "USER@example.COM", sig) {
		t.Fatal("la vérification d'email doit être insensible à la casse")
	}

	// Falsification rejetée
	if VerifyUnsubscribe(pubID, "hacker@example.com", sig) {
		t.Fatal("la vérification doit échouer sur un autre email")
	}
	if VerifyUnsubscribe("other_pub", email, sig) {
		t.Fatal("la vérification doit échouer sur une autre publication")
	}
}

func TestBuildArticleReleaseEmail_Free(t *testing.T) {
	t.Setenv("NEWSLETTER_UNSUB_SECRET", "secret-de-test-articles-32-caracteres")
	info := db.GetArticleReleaseInfoRow{
		ID:            "art_free_1",
		Title:         "Mon Super Article",
		Slug:          "mon-super-article",
		IsPremium:     false,
		Content:       "<p>Bonjour tout le monde ! Ceci est un article libre.</p>",
		PublisherId:   "pub_test",
		PublisherName: "Chronique Tech",
		Subdomain:     pgtype.Text{String: "tech", Valid: true},
	}
	link := "https://tech.qoe.fi/mon-super-article"
	recipient := "abonne@example.com"

	res := BuildArticleReleaseEmail(info, link, recipient)

	if res.FromName != "Chronique Tech" {
		t.Fatalf("FromName = %q", res.FromName)
	}
	if res.Subject != "Mon Super Article" {
		t.Fatalf("Subject = %q", res.Subject)
	}
	if !strings.Contains(res.HTML, "Bonjour tout le monde !") {
		t.Fatal("Le contenu de l'article doit figurer dans le mail gratuit")
	}
	if !strings.Contains(res.HTML, "Se désabonner") {
		t.Fatal("Lien de désabonnement absent")
	}
	if !strings.Contains(res.Text, "Bonjour tout le monde") {
		t.Fatalf("version texte sans le contenu de l'article : %q", res.Text)
	}
	if !strings.Contains(res.Text, link) || !strings.Contains(res.Text, "Se désabonner") {
		t.Errorf("version texte sans lien ou désabonnement : %q", res.Text)
	}
	if !strings.Contains(res.Text, "via qoe.fi") {
		t.Errorf("identité qoe.fi absente de la version texte : %q", res.Text)
	}
	if !strings.Contains(res.HTML, "qoe.fi") {
		t.Fatal("identité qoe.fi absente du pied de page HTML")
	}
}

// La coquille ne doit jamais rendre de lien vide quand la désinscription ne
// s'applique pas (campagnes plateforme, imports, aperçu sans secret), et
// doit respecter la langue + la raison de réception fournies.
func TestRenderEmailLayoutWithOptions_NoBrokenLinkAndLang(t *testing.T) {
	htmlPart := RenderEmailLayoutWithOptions(EmailLayoutOptions{
		Lang:        "en",
		ConsentText: "You receive this because <test> & friends.",
	}, "La Gazette", "", "https://gazette.qoe.fi", "preview", "Subject", "<p>Body</p>", "", "")

	if strings.Contains(htmlPart, `href=""`) {
		t.Fatal("lien vide href=\"\" rendu dans la coquille")
	}
	if strings.Contains(htmlPart, "Se désabonner") {
		t.Fatal("lien de désabonnement rendu alors qu'il n'y en a pas")
	}
	if !strings.Contains(htmlPart, `<html lang="en">`) {
		t.Fatal("langue HTML non respectée")
	}
	if !strings.Contains(htmlPart, "&lt;test&gt; &amp; friends") {
		t.Fatal("raison de réception non échappée")
	}
	if !strings.Contains(htmlPart, "Support") || !strings.Contains(htmlPart, "https://qoe.fi/support") {
		t.Fatal("lien support qoe.fi absent")
	}
}

// Sans secret de désinscription, le mail de parution part sans lien mort.
func TestBuildArticleReleaseEmail_NoSecretNoBrokenLink(t *testing.T) {
	t.Setenv("NEWSLETTER_UNSUB_SECRET", "")
	info := db.GetArticleReleaseInfoRow{
		Title:         "Libre",
		Slug:          "libre",
		Content:       "<p>Corps public.</p>",
		PublisherId:   "pub_test",
		PublisherName: "Chronique Tech",
	}
	res := BuildArticleReleaseEmail(info, "https://tech.qoe.fi/libre", "abonne@example.com")
	if strings.Contains(res.HTML, `href=""`) {
		t.Fatal("lien de désabonnement vide rendu sans secret")
	}
	if strings.Contains(res.Text, "Se désabonner :") {
		t.Fatal("ligne de désabonnement vide dans la version texte")
	}
}

func TestBuildArticleReleaseEmail_PremiumZeroLeak(t *testing.T) {
	info := db.GetArticleReleaseInfoRow{
		ID:            "art_prem_1",
		Title:         "Dossier Secret",
		Slug:          "dossier-secret",
		IsPremium:     true,
		Content:       "<p>Teaser public.</p><!--qoe-paywall--><p>SECRET PAYANT CONFIDENTIEL</p>",
		PublisherId:   "pub_test",
		PublisherName: "Chronique Tech",
		Subdomain:     pgtype.Text{String: "tech", Valid: true},
	}
	link := "https://tech.qoe.fi/dossier-secret"
	recipient := "abonne@example.com"

	res := BuildArticleReleaseEmail(info, link, recipient)

	if !strings.Contains(res.HTML, "Teaser public.") {
		t.Fatal("Le teaser public pré-paywall doit figurer")
	}
	if strings.Contains(res.HTML, "SECRET PAYANT CONFIDENTIEL") {
		t.Fatal("Fuite de contenu payant détectée dans le mail !")
	}
	if !strings.Contains(res.HTML, "réservé aux abonnés") {
		t.Fatal("Bannière paywall absente")
	}
	if !strings.Contains(res.HTML, "Lire l'article") {
		t.Fatal("CTA Lire l'article absent")
	}
	if strings.Contains(res.Text, "SECRET PAYANT CONFIDENTIEL") {
		t.Fatal("Fuite de contenu payant détectée dans la version texte !")
	}
	if !strings.Contains(res.Text, "Teaser public.") || !strings.Contains(res.Text, "réservé aux abonnés") {
		t.Errorf("version texte du paywall incomplète : %q", res.Text)
	}
}
