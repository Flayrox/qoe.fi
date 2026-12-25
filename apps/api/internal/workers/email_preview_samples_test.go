package workers

import (
	"strings"
	"testing"
)

func TestEmailPreviewSamples_CoversAllTemplates(t *testing.T) {
	t.Setenv("NEWSLETTER_UNSUB_SECRET", "preview-test-secret")
	t.Setenv("QOE_PUBLIC_URL", "https://qoe.test")
	t.Setenv("QOE_CONFIRM_BASE_URL", "https://api.qoe.test")
	t.Setenv("QOE_STUDIO_URL", "https://studio.qoe.test")

	samples := EmailPreviewSamples()
	if len(samples) < 14 {
		t.Fatalf("échantillons = %d, attendu au moins 14", len(samples))
	}
	seen := map[string]bool{}
	byID := map[string]EmailPreviewSample{}
	for _, s := range samples {
		if s.ID == "" || s.Name == "" || s.Subject == "" || s.HTML == "" || s.Text == "" {
			t.Errorf("échantillon incomplet: %+v", s)
		}
		if !strings.Contains(strings.ToLower(s.HTML), "<html") && !strings.Contains(strings.ToLower(s.HTML), "<!doctype") {
			t.Errorf("%s: HTML sans document complet", s.ID)
		}
		if seen[s.ID] {
			t.Errorf("identifiant dupliqué: %s", s.ID)
		}
		seen[s.ID] = true
		byID[s.ID] = s
	}

	for _, id := range []string{"subscriber-confirm-fr", "subscriber-welcome-en", "newsletter", "article-release", "import-reconfirm", "staff-campaign-publisher", "staff-campaign-account", "security-alert", "legal-notice", "legal-review-reminder", "notification-generic", "notification-system-alert", "inactivity-reminder-fr", "inactivity-reminder-en"} {
		if _, ok := byID[id]; !ok {
			t.Errorf("échantillon manquant: %s", id)
		}
	}

	prefsURL := "https://qoe.test/settings/notifications"
	for _, id := range []string{"notification-generic", "notification-system-alert"} {
		s := byID[id]
		if !strings.Contains(s.HTML, prefsURL) || !strings.Contains(s.Text, prefsURL) {
			t.Errorf("%s: lien préférences absent (HTML/texte)", id)
		}
	}
	news := byID["newsletter"]
	if news.From == "" || news.MessageType != "creator.newsletter" || !strings.Contains(news.HTML, "/v1/newsletters/unsubscribe") {
		t.Errorf("newsletter: en-tête/désinscription inattendus: from=%q type=%q", news.From, news.MessageType)
	}
	for _, id := range []string{"inactivity-reminder-fr", "inactivity-reminder-en"} {
		s := byID[id]
		if !strings.Contains(s.HTML, "/v1/newsletters/keep") || !strings.Contains(s.HTML, "/v1/newsletters/unsubscribe") {
			t.Errorf("%s: liens keep/unsubscribe absents", id)
		}
		if !strings.Contains(s.Text, "/v1/newsletters/keep") {
			t.Errorf("%s: lien keep absent du texte", id)
		}
	}
	if !strings.Contains(byID["staff-campaign-account"].HTML, prefsURL) {
		t.Error("campagne staff sans publication: lien préférences absent")
	}
}
