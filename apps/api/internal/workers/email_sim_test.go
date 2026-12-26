package workers

import (
	"strings"
	"testing"
)

func TestEmailSimScenarios_CoversAllJourneys(t *testing.T) {
	t.Setenv("NEWSLETTER_UNSUB_SECRET", "sim-test-secret")
	t.Setenv("QOE_PUBLIC_URL", "https://qoe.test")
	t.Setenv("QOE_CONFIRM_BASE_URL", "https://api.qoe.test")
	t.Setenv("QOE_STUDIO_URL", "https://studio.qoe.test")

	scenarios := EmailSimScenarios("moi@example.test", EmailSimOptions{
		From:         "noreply@qoe.test",
		BulkFrom:     "news@send.qoe.test",
		PasswordHTML: `<a href="{{ .ConfirmationURL }}">reset</a>`,
		PasswordText: `lien {{ .ConfirmationURL }}`,
		ResetURL:     "https://qoe.test/reset?token=abc",
	})
	wantIDs := EmailSimScenarioIDs()
	if len(scenarios) != len(wantIDs) {
		t.Fatalf("scénarios = %d, attendu %d", len(scenarios), len(wantIDs))
	}
	byID := map[string]EmailSimScenario{}
	for i, sc := range scenarios {
		if sc.ID != wantIDs[i] {
			t.Errorf("ordre[%d] = %q, attendu %q", i, sc.ID, wantIDs[i])
		}
		byID[sc.ID] = sc
		if sc.Label == "" || sc.Description == "" {
			t.Errorf("%s : label/description vide", sc.ID)
		}
		msg := sc.Message
		if msg.To != "moi@example.test" {
			t.Errorf("%s : To = %q", sc.ID, msg.To)
		}
		if strings.TrimSpace(msg.Subject) == "" || strings.TrimSpace(msg.HTML) == "" || strings.TrimSpace(msg.Text) == "" {
			t.Errorf("%s : message incomplet", sc.ID)
		}
		if strings.Contains(msg.HTML, `href=""`) {
			t.Errorf("%s : lien vide dans le HTML", sc.ID)
		}
		if strings.Contains(msg.HTML, "{{ .ConfirmationURL }}") || strings.Contains(msg.Text, "{{ .ConfirmationURL }}") {
			t.Errorf("%s : variable GoTrue non substituée", sc.ID)
		}
		if msg.MessageType == "" {
			t.Errorf("%s : MessageType vide", sc.ID)
		}
	}

	if got := byID["signup-welcome"].Message.MessageType; got != "subscriber.welcome" {
		t.Errorf("bienvenue type = %q", got)
	}
	if got := byID["newsletter-confirm"].Message.MessageType; got != "subscriber.confirm" {
		t.Errorf("confirmation type = %q", got)
	}
	if got := byID["password-reset"].Message.MessageType; got != "auth.recovery" {
		t.Errorf("reset type = %q", got)
	}
	if got := byID["notification"].Message.MessageType; got != "service.transactional" {
		t.Errorf("notification type = %q", got)
	}
	if got := byID["article-release"].Message.MessageType; got != "newsletter.article_published" {
		t.Errorf("parution type = %q", got)
	}
	if got := byID["newsletter"].Message.MessageType; got != "creator.newsletter" {
		t.Errorf("newsletter type = %q", got)
	}
	if got := byID["unsubscribe-one-click"].Message.MessageType; got != "creator.newsletter" {
		t.Errorf("désinscription type = %q", got)
	}

	confirm := byID["newsletter-confirm"]
	if !strings.Contains(confirm.Message.HTML, "/v1/newsletters/confirm?") ||
		!strings.Contains(confirm.Message.HTML, "sig=") {
		t.Error("le lien de confirmation signé manque dans le HTML")
	}
	if strings.Contains(confirm.Message.HTML, "TOKEN") {
		t.Error("le placeholder TOKEN n'a pas été remplacé")
	}

	unsub := byID["unsubscribe-one-click"].Message
	if !strings.Contains(unsub.ListUnsubscribe, "/v1/newsletters/unsubscribe?") ||
		!strings.Contains(unsub.ListUnsubscribe, "sig=") {
		t.Errorf("List-Unsubscribe non signé : %q", unsub.ListUnsubscribe)
	}
	if !unsub.IsBulk {
		t.Error("l'e-mail de désinscription doit être marqué bulk")
	}
	if !strings.Contains(unsub.HTML, "/v1/newsletters/unsubscribe?") {
		t.Error("lien visible de désinscription absent")
	}

	reset := byID["password-reset"].Message
	if !strings.Contains(reset.HTML, "https://qoe.test/reset?token=abc") {
		t.Error("l'URL de réinitialisation n'est pas substituée dans le HTML")
	}
	if !strings.Contains(reset.Text, "https://qoe.test/reset?token=abc") {
		t.Error("l'URL de réinitialisation n'est pas substituée dans le texte")
	}

	bounce := byID["hard-bounce-simulated"]
	if !strings.Contains(bounce.BouncePayload, `"event":"hard_bounce"`) ||
		!strings.Contains(bounce.BouncePayload, "moi@example.test") {
		t.Errorf("payload rebond inattendu : %s", bounce.BouncePayload)
	}
	if !strings.Contains(bounce.Message.Text, "aucune adresse n'a été ajoutée à la liste de suppression") {
		t.Error("le rapport de rebond doit indiquer l'absence d'écriture")
	}
}

func TestEmailSimScenarios_PasswordResetFallback(t *testing.T) {
	scenarios := EmailSimScenarios("moi@example.test", EmailSimOptions{})
	reset := scenarios[2].Message
	if reset.MessageType != "auth.recovery" {
		t.Fatalf("type = %q", reset.MessageType)
	}
	if !strings.Contains(reset.HTML, "reset-password?token=simulation") {
		t.Error("repli du modèle de réinitialisation sans lien")
	}
}

func TestEmailSimScenarios_DefaultFromAndNoSecret(t *testing.T) {
	t.Setenv("NEWSLETTER_UNSUB_SECRET", "")
	scenarios := EmailSimScenarios("moi@example.test", EmailSimOptions{})
	welcome := scenarios[0].Message
	if !strings.HasPrefix(welcome.From, "Le Média Clair <noreply@qoe.fi>") {
		t.Errorf("From = %q", welcome.From)
	}
	// Sans secret, aucun lien signé : pas de lien vide non plus.
	for _, sc := range scenarios {
		if strings.Contains(sc.Message.HTML, `href=""`) {
			t.Errorf("%s : lien vide", sc.ID)
		}
	}
}
