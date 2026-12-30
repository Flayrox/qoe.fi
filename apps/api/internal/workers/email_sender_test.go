package workers

import (
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgtype"
	db "github.com/qoefi/api/internal/database"
)

func newsletterRowWithSender(pubName, local string) db.GetNewsletterIssueWithPublisherRow {
	return db.GetNewsletterIssueWithPublisherRow{
		ID:               "issue_sender_test",
		PublisherId:      "pub_sender_test",
		Subject:          "Nouveautés",
		Html:             "<p>Bonjour</p>",
		Status:           "SENDING",
		PublisherName:    pubName,
		PublisherLogoUrl: pgtype.Text{},
		SenderLocalPart:  local,
	}
}

// L'adresse d'envoi est celle de la publication ; le nom affiché suit le nom
// de la publication, sans changer l'adresse.
func TestComposeNewsletterEmail_AdresseDeLaPublication(t *testing.T) {
	w := &NewsletterWorker{from: "news@send.qoe.fi"}
	msg := w.buildNewsletterEmail(newsletterRowWithSender("Le Média Clair", "p-1a2b3c4d"), "reader@test.dev")
	if msg.From != "Le Média Clair <p-1a2b3c4d@send.qoe.fi>" {
		t.Fatalf("From = %q", msg.From)
	}
	if msg.ListID != "p-1a2b3c4d.send.qoe.fi" {
		t.Fatalf("List-Id = %q", msg.ListID)
	}

	renamed := w.buildNewsletterEmail(newsletterRowWithSender("Le Média Renommé", "p-1a2b3c4d"), "reader@test.dev")
	if !strings.HasSuffix(renamed.From, "<p-1a2b3c4d@send.qoe.fi>") {
		t.Fatalf("renommage : adresse modifiée (%q)", renamed.From)
	}
	if !strings.HasPrefix(renamed.From, "Le Média Renommé ") {
		t.Fatalf("renommage : nom affiché non mis à jour (%q)", renamed.From)
	}
}

// Sans identité (flux hors publication ou ancien), repli sur l'adresse de
// masse globale — jamais d'adresse vide.
func TestComposeNewsletterEmail_RepliSansIdentite(t *testing.T) {
	w := &NewsletterWorker{from: "news@send.qoe.fi"}
	msg := w.buildNewsletterEmail(newsletterRowWithSender("Le Média Clair", ""), "reader@test.dev")
	if msg.From != "Le Média Clair <news@send.qoe.fi>" {
		t.Fatalf("From = %q", msg.From)
	}
	if msg.ListID != "le-m-dia-clair.qoe.fi" {
		t.Fatalf("List-Id = %q", msg.ListID)
	}
}

func TestResolveReplyToForTier(t *testing.T) {
	valid := []byte(`{"replyTo":"redaction@monjournal.fr"}`)
	if got := resolveReplyToForTier(valid, true); got != "redaction@monjournal.fr" {
		t.Errorf("Pro valide = %q, attendu redaction@monjournal.fr", got)
	}
	if got := resolveReplyToForTier(valid, false); got != "" {
		t.Errorf("Free = %q, attendu vide", got)
	}

	invalid := []byte(`{"replyTo":"Rédaction <bad@example.com>\r\nBcc: x@y.z"}`)
	if got := resolveReplyToForTier(invalid, true); got != "" {
		t.Errorf("Pro invalide = %q, attendu vide", got)
	}
	if got := resolveReplyToForTier(nil, true); got != "" {
		t.Errorf("nil = %q, attendu vide", got)
	}
}

func TestResolveNewsletterPrefsForTier(t *testing.T) {
	raw := []byte(`{
		"fromName":"Rédac Pro",
		"replyTo":"redac@example.com",
		"accentColor":"#2563EB",
		"footerNote":"Note de bas de page",
		"logoUrl":"https://cdn.qoe.fi/logo.png"
	}`)

	pro := resolveNewsletterPrefsForTier(raw, true)
	if pro.FromName != "Rédac Pro" || pro.ReplyTo != "redac@example.com" || pro.AccentColor != "#2563eb" || pro.FooterNote != "Note de bas de page" || pro.LogoURL != "https://cdn.qoe.fi/logo.png" {
		t.Fatalf("Pro prefs inattendues: %+v", pro)
	}

	free := resolveNewsletterPrefsForTier(raw, false)
	if free.FromName != "" || free.ReplyTo != "" || free.AccentColor != "" || free.FooterNote != "" {
		t.Fatalf("Free ne doit garder aucun champ Pro: %+v", free)
	}
	if free.LogoURL != "https://cdn.qoe.fi/logo.png" {
		t.Fatalf("Free doit conserver LogoURL (gratuit): %q", free.LogoURL)
	}
}
