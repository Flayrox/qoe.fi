package workers

import (
	"strings"
	"testing"

	"github.com/qoefi/api/internal/modules/admin"
)

// composeStaffCampaignEmail est la partie pure du worker de campagne : on
// vérifie sans base que le HTML et le texte restent cohérents, que le pied de
// page ne rend jamais de lien mort et que les préférences sont liées pour une
// campagne de compte (sans publication).
func TestComposeStaffCampaignEmail_AccountCampaignLinksPreferences(t *testing.T) {
	info := admin.CampaignSendContext{
		PublisherName: "qoe.fi",
		Locale:        "fr",
		SubjectFR:     "Nouveauté sur qoe.fi",
		BodyFR:        `<p>Bonjour {{publisher_name}}, découvrez la nouveauté.</p>`,
	}
	msg := composeStaffCampaignEmail(info, "reader@example.com", "news@send.qoe.fi", "")

	if msg.ListUnsubscribe != "" {
		t.Fatalf("pas d'en-tête List-Unsubscribe sans désinscription réelle: %q", msg.ListUnsubscribe)
	}
	if strings.Contains(msg.HTML, `href=""`) {
		t.Fatal("lien vide rendu dans la campagne compte")
	}
	if !strings.Contains(msg.HTML, "https://qoe.fi/settings/notifications") {
		t.Fatal("lien vers les préférences de notification absent du HTML")
	}
	if !strings.Contains(msg.Text, "https://qoe.fi/settings/notifications") {
		t.Fatal("lien vers les préférences absent de la version texte")
	}
	if strings.Contains(msg.Text, "<p>") || strings.Contains(msg.Text, "<a ") {
		t.Fatalf("la version texte ne doit pas contenir de balises HTML: %s", msg.Text)
	}
	if !strings.Contains(msg.HTML, "Gérer mes préférences de notification") {
		t.Fatal("libellé du lien de préférences absent")
	}
	if strings.Contains(msg.HTML, "qoefi") {
		t.Fatal("marque qoefi résiduelle")
	}
	if msg.MessageType != "staff.campaign" || !msg.IsBulk {
		t.Fatalf("métadonnées inattendues: type=%q bulk=%v", msg.MessageType, msg.IsBulk)
	}
}

func TestComposeStaffCampaignEmail_EnglishPublisherCampaign(t *testing.T) {
	info := admin.CampaignSendContext{
		PublisherID:   "pub_1",
		PublisherName: "La Gazette",
		Locale:        "en",
		SubjectFR:     "Sujet FR",
		BodyFR:        "<p>Corps FR</p>",
		SubjectEN:     "Hello readers",
		BodyEN:        `<p>Read <strong>this</strong> on {{publisher_name}}.</p>`,
	}
	unsub := "https://api.qoe.fi/v1/newsletters/unsubscribe?pub=pub_1&email=e&sig=s"
	msg := composeStaffCampaignEmail(info, "reader@example.com", "news@send.qoe.fi", unsub)

	if msg.Subject != "Hello readers" {
		t.Fatalf("sujet = %q", msg.Subject)
	}
	if !strings.Contains(msg.HTML, `<html lang="en">`) {
		t.Fatal("langue HTML attendue : en")
	}
	if !strings.Contains(msg.HTML, "You receive this email because you subscribed to La Gazette.") {
		t.Fatal("raison de réception EN absente du pied de page")
	}
	if msg.ListUnsubscribe != unsub {
		t.Fatalf("List-Unsubscribe = %q", msg.ListUnsubscribe)
	}
	if !strings.Contains(msg.HTML, "Se désabonner") || !strings.Contains(msg.Text, "Se désabonner") {
		t.Fatal("lien de désabonnement visible absent")
	}
	if strings.Contains(msg.Text, "<p>") || strings.Contains(msg.Text, "<strong>") {
		t.Fatalf("balises HTML résiduelles dans le texte: %s", msg.Text)
	}
	if !strings.Contains(msg.Text, "Read this on La Gazette.") {
		t.Fatalf("contenu texte inattendu: %s", msg.Text)
	}
	if msg.From != "La Gazette <news@send.qoe.fi>" {
		t.Fatalf("From = %q", msg.From)
	}
}

func TestComposeStaffCampaignEmail_FeatureLaunchReason(t *testing.T) {
	info := admin.CampaignSendContext{
		InterestID:    "interest_1",
		PublisherName: "qoe.fi",
		Locale:        "fr",
		SubjectFR:     "Lancement",
		BodyFR:        `<p>Une nouvelle fonctionnalité est disponible.</p>`,
	}
	unsub := "https://api.qoe.fi/v1/features/unsubscribe?token=t"
	msg := composeStaffCampaignEmail(info, "reader@example.com", "news@send.qoe.fi", unsub)
	if !strings.Contains(msg.HTML, "vous avez demandé à être informé(e) de ce lancement") {
		t.Fatal("raison de réception du lancement absente")
	}
	if msg.ListUnsubscribe != unsub {
		t.Fatalf("List-Unsubscribe = %q", msg.ListUnsubscribe)
	}
	if strings.Contains(msg.HTML, `href=""`) {
		t.Fatal("lien vide rendu")
	}
}
